require "webrick"
require "json"
require "openssl"
require "csv"
require "securerandom"
require "fileutils"
require "net/http"
require "uri"

root = File.expand_path(__dir__)
port = Integer(ENV.fetch("PORT", "8000"))

env_path = File.join(root, ".env")
if File.file?(env_path)
  File.readlines(env_path).each do |line|
    line = line.strip
    next if line.empty? || line.start_with?("#")
    key, value = line.split("=", 2)
    ENV[key] = value.to_s.strip unless ENV.key?(key)
  end

  registrations_path = File.join(root, "registrations.csv")
  csv_headers = %w[
    id
    created_at
    first_name
    last_name
    phone
    slot
    amount
    status
    confirmed_at
  ]

  def json_response(response, status, payload)
    response.status = status
    response["Content-Type"] = "application/json"
    response.body = JSON.generate(payload)
  end

  def read_registrations(path)
    return [] unless File.file?(path)

    CSV.read(path, headers: true).map(&:to_h)
  rescue CSV::MalformedCSVError
    []
  end

  def write_registrations(path, headers, rows)
    temporary_path = "#{path}.tmp"
    CSV.open(temporary_path, "w", write_headers: true, headers: headers) do |csv|
      rows.each { |row| csv << headers.map { |header| row[header].to_s } }
    end
    File.rename(temporary_path, path)
  end

  def normalize_phone(phone)
    digits = phone.to_s.gsub(/\D/, "")
    if digits.start_with?("00")
      "+#{digits.delete_prefix('00')}"
    elsif digits.start_with?("0")
      "+49#{digits.delete_prefix('0')}"
    elsif digits.start_with?("49")
      "+#{digits}"
    elsif digits.empty?
      ""
    else
      "+#{digits}"
    end
  end

  def send_twilio_confirmation(phone)
    account_sid = ENV.fetch("TWILIO_ACCOUNT_SID", "")
    auth_token = ENV.fetch("TWILIO_AUTH_TOKEN", "")
    return { sent: false, reason: "Twilio not configured" } if account_sid.empty? || auth_token.empty?

    message = ENV.fetch(
      "CONFIRMATION_SMS_TEMPLATE",
      "Deine Teilnahme ist bestaetigt. Wir freuen uns auf dich!"
    )
    from_phone = ENV.fetch("TWILIO_FROM_PHONE", "")
    whatsapp_from = ENV.fetch("TWILIO_WHATSAPP_FROM", "")
    return { sent: false, reason: "Twilio sender not configured" } if from_phone.empty? && whatsapp_from.empty?

    use_whatsapp = !whatsapp_from.empty?
    sender = use_whatsapp ? whatsapp_from : from_phone
    recipient = use_whatsapp ? "whatsapp:#{phone}" : phone

    uri = URI("https://api.twilio.com/2010-04-01/Accounts/#{account_sid}/Messages.json")
    request = Net::HTTP::Post.new(uri)
    request.basic_auth(account_sid, auth_token)
    request.set_form_data(
      "From" => use_whatsapp ? "whatsapp:#{sender.delete_prefix('whatsapp:')}" : sender,
      "To" => recipient,
      "Body" => message
    )

    response = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) do |http|
      http.request(request)
    end

    if response.is_a?(Net::HTTPSuccess)
      { sent: true }
    else
      { sent: false, reason: "Twilio rejected the message", status: response.code }
    end
  rescue StandardError => error
    { sent: false, reason: error.message }
  end
end

server = WEBrick::HTTPServer.new(
  Port: port,
  BindAddress: ENV.fetch("BIND_ADDRESS", "127.0.0.1"),
  DocumentRoot: root
)

server.mount_proc "/api/admin/confirm" do |request, response|
  body = JSON.parse(request.body.to_s) rescue {}
  configured = ENV.fetch("FELIX_ADMIN_PASSWORD", "")
  password = body["password"].to_s
  registration_id = body["id"].to_s

  if configured.empty?
    json_response(response, 503, { ok: false, error: "Admin password not configured" })
  elsif password.bytesize != configured.bytesize ||
        !OpenSSL.fixed_length_secure_compare(password, configured)
    json_response(response, 401, { ok: false, error: "Unauthorized" })
  else
    File.open(registrations_path, File::RDWR | File::CREAT, 0o600) do |file|
      file.flock(File::LOCK_EX)
      rows = read_registrations(registrations_path)
      row = rows.find { |candidate| candidate["id"] == registration_id }
      unless row
        json_response(response, 404, { ok: false, error: "Registration not found" })
        next
      end

      row["status"] = "confirmed"
      row["confirmed_at"] = Time.now.utc.iso8601
      write_registrations(registrations_path, csv_headers, rows)
      notification = send_twilio_confirmation(row["phone"])
      json_response(
        response,
        200,
        { ok: true, id: registration_id, status: "confirmed", notification: notification }
      )
    end
  end
end

server.mount_proc "/api/analytics/registrations" do |request, response|
  if request.request_method != "GET"
    json_response(response, 405, { ok: false, error: "Method not allowed" })
  elsif request["X-Analytics-Password"].to_s != ENV.fetch("ANALYTICS_PASSWORD", "celestial2027")
    json_response(response, 401, { ok: false, error: "Unauthorized" })
  else
    registrations = read_registrations(registrations_path)
    confirmed = registrations.select { |row| row["slot"] == "19:30" && row["status"] == "confirmed" }
    pending = registrations.select { |row| row["slot"] == "19:30" && row["status"] == "pending" }
    json_response(
      response,
      200,
      {
        ok: true,
        dataSource: "local",
        confirmedAmounts: confirmed.map { |row| row["amount"].to_f },
        pendingAmounts: pending.map { |row| row["amount"].to_f }
      }
    )
  end
end

server.mount_proc "/api/registrations" do |request, response|
  if request.request_method == "POST"
    body = JSON.parse(request.body.to_s) rescue {}
    first_name = body["firstName"].to_s.strip
    last_name = body["lastName"].to_s.strip
    phone = normalize_phone(body["phone"])
    slot = body["slot"].to_s
    amount = Integer(body["amount"].to_s, exception: false) || 0

    if first_name.empty? || last_name.empty? || phone.empty? ||
       !["19:30", "21:30"].include?(slot)
      json_response(response, 422, { ok: false, error: "Invalid registration" })
      next
    end

    if slot == "21:30"
      amount = 0
    elsif amount < 10 || amount > 40
      json_response(response, 422, { ok: false, error: "Amount must be between 10 and 40" })
      next
    end

    registration = {
      "id" => SecureRandom.uuid,
      "created_at" => Time.now.utc.iso8601,
      "first_name" => first_name,
      "last_name" => last_name,
      "phone" => phone,
      "slot" => slot,
      "amount" => amount,
      "status" => slot == "19:30" ? "pending" : "confirmed",
      "confirmed_at" => slot == "21:30" ? Time.now.utc.iso8601 : ""
    }

    File.open(registrations_path, File::RDWR | File::CREAT, 0o600) do |file|
      file.flock(File::LOCK_EX)
      rows = read_registrations(registrations_path)
      rows << registration
      write_registrations(registrations_path, csv_headers, rows)
    end

    notification = slot == "21:30" ? send_twilio_confirmation(registration["phone"]) : nil
    json_response(
      response,
      201,
      {
        ok: true,
        id: registration["id"],
        status: registration["status"],
        notification: notification
      }
    )
  elsif request.request_method == "GET"
    configured = ENV.fetch("FELIX_ADMIN_PASSWORD", "")
    password = request["X-Admin-Password"].to_s
    if configured.empty? ||
       password.bytesize != configured.bytesize ||
       !OpenSSL.fixed_length_secure_compare(password, configured)
      json_response(response, 401, { ok: false, error: "Unauthorized" })
    else
      json_response(response, 200, { ok: true, registrations: read_registrations(registrations_path) })
    end
  else
    json_response(response, 405, { ok: false, error: "Method not allowed" })
  end
end

trap("INT") { server.shutdown }
trap("TERM") { server.shutdown }

puts "Listening at http://#{server.config[:BindAddress]}:#{port}"
server.start
