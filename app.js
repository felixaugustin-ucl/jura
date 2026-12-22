import {
  ShaderMount,
  liquidMetalFragmentShader,
  toProcessedLiquidMetal
} from "./vendor/paper-shaders/index.js";
import * as THREE from "./vendor/three/three.module.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";
import { defaultFaqs } from "./content.js";

const joinButton = document.querySelector("#join-button");
const joinDialog = document.querySelector("#join-dialog");
const joinForm = document.querySelector("#join-form");
const closeDialog = document.querySelector("#close-dialog");
const formStatus = document.querySelector("#form-status");
const liquidMounts = [];
let updateRifleScene = () => {};

const rifleCanvas = document.querySelector("#rifle-canvas");
const rifleSection = document.querySelector("#rifle-section");
const rifleBore = document.querySelector("#rifle-bore");
const yearHeader = document.querySelector("#year-header");
let liquidTransitionComplete = false;

const playlistTrack = document.querySelector("#playlist-track");
const playlistSlides = [...document.querySelectorAll(".playlist-slide")];
const playlistDots = [...document.querySelectorAll(".playlist-dot")];
let activePlaylist = 0;

function setActivePlaylist(index, behavior = "smooth") {
  if (!playlistTrack || !playlistSlides.length) return;
  activePlaylist = Math.max(0, Math.min(playlistSlides.length - 1, index));
  playlistTrack.scrollTo({
    left: playlistSlides[activePlaylist].offsetLeft,
    behavior
  });
  playlistDots.forEach((dot, dotIndex) => {
    const active = dotIndex === activePlaylist;
    dot.classList.toggle("active", active);
    dot.setAttribute("aria-current", active ? "true" : "false");
  });
}

playlistDots.forEach((dot, index) => {
  dot.addEventListener("click", () => setActivePlaylist(index));
});
playlistTrack?.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  setActivePlaylist(activePlaylist + (event.key === "ArrowRight" ? 1 : -1));
});
playlistTrack?.addEventListener("scroll", () => {
  const index = playlistSlides.reduce((closest, slide, slideIndex) => {
    const distance = Math.abs(slide.offsetLeft - playlistTrack.scrollLeft);
    const closestDistance = Math.abs(
      playlistSlides[closest].offsetLeft - playlistTrack.scrollLeft
    );
    return distance < closestDistance ? slideIndex : closest;
  }, 0);
  activePlaylist = index;
  playlistDots.forEach((dot, dotIndex) => {
    const active = dotIndex === activePlaylist;
    dot.classList.toggle("active", active);
    dot.setAttribute("aria-current", active ? "true" : "false");
  });
}, { passive: true });
window.addEventListener("resize", () => setActivePlaylist(activePlaylist, "auto"), {
  passive: true
});
setActivePlaylist(0, "auto");

function renderFaqs(faqs) {
  const faqList = document.querySelector("#faq-list");
  const faqSection = document.querySelector(".faq-section");
  if (!faqList || !faqSection) return;

  const signature = JSON.stringify(faqs);
  if (faqList.dataset.signature === signature) return;

  faqList.dataset.signature = signature;
  faqList.replaceChildren();
  for (const faq of faqs) {
    const item = document.createElement("article");
    item.className = "faq-item";
    const question = document.createElement("h2");
    question.textContent = faq.question;
    const answer = document.createElement("p");
    answer.textContent = faq.answer;
    item.append(question, answer);
    faqList.append(item);
  }
  faqSection.style.setProperty("--faq-height", `${Math.max(2, faqs.length + 2) * 100}vh`);
  updateScrollState();
}

async function loadFaqs() {
  renderFaqs(defaultFaqs);
  try {
    const response = await fetch("/api/faqs", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload.faqs)) {
      throw new Error(payload.error || "FAQs konnten nicht geladen werden.");
    }
    renderFaqs(payload.faqs);
  } catch (error) {
    console.error(error);
  }
}

if (rifleCanvas && rifleSection) {
  const renderer = new THREE.WebGLRenderer({
    canvas: rifleCanvas,
    alpha: true,
    antialias: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.001, 20);
  const rifleRoot = new THREE.Group();
  scene.add(rifleRoot);

  scene.add(new THREE.AmbientLight(0xffffff, 1.8));
  scene.add(new THREE.HemisphereLight(0xffffff, 0x242424, 2.8));
  const key = new THREE.DirectionalLight(0xffffff, 6.5);
  key.position.set(-2.5, 3.5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xb8d2ff, 4.6);
  rim.position.set(3, -1, -3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 2.4);
  fill.position.set(0, 0.5, -4);
  scene.add(fill);

  let rifleLoaded = false;
  let muzzlePosition = new THREE.Vector3(0, 0.06, 0.56);
  const muzzleAxisLocal = new THREE.Vector3(0, 0, 1);
  let target = new THREE.Vector3();
  const worldMuzzle = new THREE.Vector3();
  const barrelAxis = new THREE.Vector3();
  const alignmentEnd = 0.5;
  const sidePosition = new THREE.Vector3(0.05, 0.17, 1.85);
  const sideTarget = new THREE.Vector3(0, 0.03, 0);
  const axisPosition = new THREE.Vector3();
  const axisTarget = new THREE.Vector3();
  let renderWidth = 0;
  let renderHeight = 0;

  const resizeRifle = () => {
    const rect = rifleCanvas.getBoundingClientRect();
    renderWidth = Math.max(1, Math.round(rect.width));
    renderHeight = Math.max(1, Math.round(rect.height));
    renderer.setSize(renderWidth, renderHeight, false);
    camera.aspect = renderWidth / renderHeight;
    camera.updateProjectionMatrix();
  };

  const renderRifle = () => {
    if (rifleLoaded) renderer.render(scene, camera);
  };

  updateRifleScene = () => {
    if (!rifleLoaded) return;
    const scrollDistance = Math.max(1, rifleSection.offsetHeight - window.innerHeight);
    const progress = Math.max(0, Math.min(1, (window.scrollY - rifleSection.offsetTop) / scrollDistance));
    const introProgress = Math.max(0, Math.min(1, window.scrollY / Math.max(1, window.innerHeight * 0.82)));
    const reveal = introProgress * introProgress * (3 - 2 * introProgress);
    const turnStart = Math.max(
      0,
      Math.min(
        alignmentEnd,
        (window.innerHeight * 0.82 - rifleSection.offsetTop) / scrollDistance
      )
    );
    const turn = Math.max(0, Math.min(1, (progress - turnStart) / Math.max(0.001, alignmentEnd - turnStart)));
    const turnEase = turn * turn * turn * (turn * (turn * 6 - 15) + 10);
    const zoomProgress = Math.max(0, (progress - alignmentEnd) / (1 - alignmentEnd));
    const zoomEase = zoomProgress * zoomProgress * zoomProgress
      * (zoomProgress * (zoomProgress * 6 - 15) + 10);
    const collapsedWild = document.querySelector("#crt-canvas");
    if (collapsedWild) {
      collapsedWild.style.opacity = String(1 - reveal * reveal);
    }

    rifleRoot.rotation.y = -Math.PI / 2 + turnEase * Math.PI / 2;
    rifleRoot.rotation.z = 0;
    rifleRoot.position.y = THREE.MathUtils.lerp(-0.12, 0.46, turnEase);

    rifleRoot.updateMatrixWorld(true);
    worldMuzzle.copy(muzzlePosition).applyMatrix4(rifleRoot.matrixWorld);
    barrelAxis.copy(muzzleAxisLocal).transformDirection(rifleRoot.matrixWorld).normalize();
    const outsideDistance = 0.002 + 1.278 * Math.pow(1 - zoomEase, 3);
    axisPosition.copy(worldMuzzle).addScaledVector(barrelAxis, outsideDistance);
    axisTarget.copy(worldMuzzle).addScaledVector(barrelAxis, -0.34);
    const alignment = turnEase;
    camera.position.lerpVectors(sidePosition, axisPosition, alignment);
    target.lerpVectors(sideTarget, axisTarget, alignment);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    camera.fov = 34;
    camera.updateProjectionMatrix();
    renderer.domElement.style.opacity = String(Math.sqrt(turn));
    if (rifleBore) {
      const boreProgress = Math.max(0, Math.min(1, (zoomProgress - 0.42) / 0.22));
      const boreEase = boreProgress * boreProgress * (3 - 2 * boreProgress);
      const projectedMuzzle = worldMuzzle.clone().project(camera);
      const x = (projectedMuzzle.x * 0.5 + 0.5) * renderWidth;
      const y = (-projectedMuzzle.y * 0.5 + 0.5) * renderHeight;
      const finalDiameter = Math.hypot(renderWidth, renderHeight) * 1.45;
      const diameter = 6 + boreEase * finalDiameter;
      rifleBore.style.left = `${x}px`;
      rifleBore.style.top = `${y}px`;
      rifleBore.style.width = `${diameter}px`;
      rifleBore.style.height = `${diameter}px`;
      rifleBore.style.opacity = String(boreProgress > 0 ? Math.min(1, boreProgress * 2.5) : 0);
      const liquidReveal = THREE.MathUtils.smootherstep(zoomProgress, 0.58, 0.72);
      const meltProgress = Math.max(0, Math.min(1, (zoomProgress - 0.68) / 0.24));
      const eraseYearProgress = THREE.MathUtils.smootherstep(meltProgress, 0.08, 0.92);
      const revealYearProgress = eraseYearProgress;
      const mask2026 = document.querySelector("#liquid-2026");
      const mask2027 = document.querySelector("#liquid-2027");
      if (mask2026) {
        mask2026.style.opacity = liquidTransitionComplete
          ? "0"
          : String(liquidReveal * (1 - eraseYearProgress));
        mask2026.style.transform = "translate(-50%, -50%)";
      }
      if (mask2027) {
        mask2027.style.opacity = liquidTransitionComplete
          ? "1"
          : String(liquidReveal * revealYearProgress);
        mask2027.style.transform = liquidTransitionComplete
          ? "none"
          : "translate(-50%, -50%)";
      }
      if (!liquidTransitionComplete) {
        liquidMounts.forEach((mount) => {
          mount.setSpeed(0);
          const flowProgress = THREE.MathUtils.smootherstep(
            zoomProgress,
            0.58,
            0.98
          );
          const startFrame = mount.parentElement.id === "liquid-2027" ? 3800 : 3500;
          mount.setFrame(startFrame + flowProgress * 7200);
        });
      }
      const mounted2027 = document.querySelector("#liquid-2027")?.paperShaderMount;
      if (yearHeader && mounted2027) {
        const headerProgress = zoomProgress >= 0.992
          ? THREE.MathUtils.smootherstep(zoomProgress, 0.992, 0.999)
          : 0;
        const shouldStick = zoomProgress >= 0.999;
        const shouldPreviewHeader = headerProgress > 0;
        yearHeader.style.setProperty("--header-progress", String(headerProgress));
        document.body.classList.toggle("is-year-header-preview", shouldPreviewHeader);
        if (shouldPreviewHeader && mask2027.parentElement !== yearHeader) {
          yearHeader.append(mask2027);
          const wildCanvas = document.querySelector("#crt-canvas");
          if (wildCanvas) yearHeader.append(wildCanvas);
          if (mask2026) mask2026.style.opacity = "0";
          window.dispatchEvent(new Event("resize"));
        } else if (!shouldPreviewHeader && mask2027.parentElement === yearHeader) {
          liquidTransitionComplete = false;
          const glitchShell = document.querySelector(".logo-glitch-shell");
          rifleBore.append(mask2027);
          const wildCanvas = document.querySelector("#crt-canvas");
          if (glitchShell && wildCanvas) glitchShell.append(wildCanvas);
          mounted2027.setSpeed(0);
          window.dispatchEvent(new Event("resize"));
        }
        if (shouldStick) {
          liquidTransitionComplete = true;
          document.body.classList.add("is-year-header");
          mounted2027.setSpeed(0.16);
        } else if (liquidTransitionComplete) {
          liquidTransitionComplete = false;
          document.body.classList.remove("is-year-header");
          mounted2027.setSpeed(0);
        }
      }
    }
    renderRifle();
  };

  new GLTFLoader().loadAsync("assets/models/bolt-action-rifle.glb").then(({ scene: model }) => {
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(center);
    model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.material?.isMeshStandardMaterial) {
        object.material.roughness = 0.32;
        object.material.metalness = Math.min(0.92, object.material.metalness);
      }
    });
    muzzlePosition.copy(new THREE.Vector3(0, 0.0856, 0.6432)).sub(center);
    rifleRoot.add(model);
    rifleLoaded = true;
    resizeRifle();
    updateRifleScene();
  }).catch((error) => {
    console.error("Could not load rifle model", error);
  });

  window.addEventListener("resize", () => {
    resizeRifle();
    updateRifleScene();
  }, { passive: true });
}

const updateScrollState = () => {
  document.body.classList.toggle("has-scrolled", window.scrollY > 80);
  const hero = document.querySelector(".logo-hero");
  const glitchShell = document.querySelector(".logo-glitch-shell");
  const crtCanvas = document.querySelector("#crt-canvas");
  const crtSnow = document.querySelector("#crt-snow");
  const heroProgress = hero
    ? Math.max(0, Math.min(1, -hero.getBoundingClientRect().top / Math.max(1, hero.offsetHeight * 0.82)))
    : 0;
  if (hero && glitchShell) {
    const eased = heroProgress * heroProgress * (3 - 2 * heroProgress);
    glitchShell.style.position = "fixed";
    glitchShell.style.left = "0";
    glitchShell.style.top = "0";
    glitchShell.style.width = "100vw";
    glitchShell.style.height = "100vh";
    glitchShell.style.zIndex = "20";
    glitchShell.style.pointerEvents = "none";
    glitchShell.style.transformOrigin = "left top";
    glitchShell.style.transform = "none";
    glitchShell.style.opacity = String(1 - eased);
    glitchShell.style.filter = `saturate(${1 - eased * 0.25}) brightness(${1 - eased * 0.08})`;
    if (crtCanvas) {
      const initialWidth = Math.min(window.innerWidth * 0.72, 760);
      const logoScale = 1 - eased * 0.08;
      const canvasWidth = initialWidth * logoScale;
      const canvasHeight = canvasWidth * (2 / 3);
      crtCanvas.style.position = "absolute";
      crtCanvas.style.left = "50%";
      crtCanvas.style.top = "50%";
      crtCanvas.style.width = `${canvasWidth}px`;
      crtCanvas.style.height = `${canvasHeight}px`;
      crtCanvas.style.aspectRatio = "3 / 2";
      crtCanvas.style.transform = "translate(-50%, -50%)";
    }
    if (crtSnow) {
      crtSnow.style.position = "absolute";
      crtSnow.style.inset = "0";
      crtSnow.style.width = "100vw";
      crtSnow.style.height = "100vh";
      crtSnow.style.transform = "none";
    }
  }
  updateRifleScene();
  const scrollCtaReveal = THREE.MathUtils.smoothstep(
    window.scrollY,
    1,
    Math.max(2, window.innerHeight * 0.08)
  );
  const faqSection = document.querySelector(".faq-section");
  const faqItems = [...document.querySelectorAll(".faq-item")];
  const faqTitle = document.querySelector(".faq-title");
  if (faqSection) {
    const rect = faqSection.getBoundingClientRect();
    const distance = Math.max(1, faqSection.offsetHeight - window.innerHeight);
    const faqProgress = Math.max(0, Math.min(1, -rect.top / distance));
    const faqEntered = rect.top <= window.innerHeight + 1;
    document.body.classList.toggle("is-faq-active", faqEntered);
    const titleReveal = faqEntered ? 1 : 0;
    const endingProgress = faqProgress >= 0.999
      ? 1
      : THREE.MathUtils.smoothstep(faqProgress, 0.82, 1);
    if (faqTitle) faqTitle.style.opacity = String(titleReveal * (1 - endingProgress));
    faqItems.forEach((item, index) => {
      const start = index / faqItems.length;
      const end = (index + 1) / faqItems.length;
      const itemProgress = Math.max(0, Math.min(1, (faqProgress - start) / (end - start)));
      const fadeIn = index === 0
        ? 1
        : THREE.MathUtils.smoothstep(itemProgress, 0.04, 0.16);
      const fadeOut = THREE.MathUtils.smoothstep(itemProgress, 0.84, 0.96);
      item.style.opacity = String(fadeIn * (1 - fadeOut));
      item.style.visibility = itemProgress >= 1 || fadeIn * (1 - fadeOut) > 0.001
        ? "visible"
        : "hidden";
      item.style.transform = `translate(-50%, -50%) translateY(${(1 - fadeIn) * 48 - fadeOut * 48}px)`;
    });
    const joinButton = document.querySelector("#join-button");
    if (joinButton) {
      joinButton.style.opacity = String(scrollCtaReveal);
      joinButton.style.pointerEvents = scrollCtaReveal > 0 ? "auto" : "none";
    }
  }
  const mediaSection = document.querySelector(".media-section");
  const playlistStage = document.querySelector(".playlist-stage");
  const instagramStage = document.querySelector(".instagram-section");
  if (mediaSection && playlistStage && instagramStage) {
    const mediaRect = mediaSection.getBoundingClientRect();
    const mediaDistance = Math.max(1, mediaSection.offsetHeight - window.innerHeight);
    const mediaProgress = Math.max(0, Math.min(1, -mediaRect.top / mediaDistance));

    [playlistStage, instagramStage].forEach((stage, index) => {
      const start = index / 2;
      const end = (index + 1) / 2;
      const stageProgress = Math.max(
        0,
        Math.min(1, (mediaProgress - start) / (end - start))
      );
      const fadeIn = THREE.MathUtils.smoothstep(stageProgress, 0.04, 0.16);
      const fadeOut = THREE.MathUtils.smoothstep(stageProgress, 0.84, 0.96);
      stage.style.opacity = String(fadeIn * (1 - fadeOut));
      stage.style.visibility = stageProgress >= 1 || fadeIn * (1 - fadeOut) > 0.001
        ? "visible"
        : "hidden";
      stage.style.transform = `translateY(${(1 - fadeIn) * 48 - fadeOut * 48}px)`;
      stage.style.pointerEvents = fadeIn > 0 && fadeOut < 0.99 ? "auto" : "none";
    });
    const ctaCenterProgress = THREE.MathUtils.smoothstep(mediaProgress, 0.82, 1);
    const ctaEdge = Number.parseFloat(getComputedStyle(joinButton).getPropertyValue("--cta-edge")) || 32;
    joinButton.style.right = `${ctaEdge + (window.innerWidth / 2 - ctaEdge - joinButton.offsetWidth / 2) * ctaCenterProgress}px`;
    joinButton.style.bottom = `${ctaEdge + (window.innerHeight * 0.5 - ctaEdge - joinButton.offsetHeight / 2) * ctaCenterProgress}px`;
  }
};

window.addEventListener("scroll", updateScrollState, { passive: true });
updateScrollState();
loadFaqs();

function scheduleHeroGlitch() {
  const burst = () => {
    document.body.classList.remove("is-hero-glitch-quiet");
    document.body.classList.add("is-hero-glitching");
    window.setTimeout(() => {
      document.body.classList.remove("is-hero-glitching");
      document.body.classList.add("is-hero-glitch-quiet");
    }, 450 + Math.random() * 950);
  };

  burst();
  window.setInterval(() => {
    document.body.classList.remove("is-hero-glitch-quiet", "is-hero-glitching");
    window.setTimeout(burst, 2200 + Math.random() * 3800);
  }, 5200);
}

scheduleHeroGlitch();

joinButton.addEventListener("click", () => {
  joinDialog.showModal();
  showSignupStep(1);
  updateSlot();
  joinDialog.querySelector("input").focus();
});

closeDialog.addEventListener("click", () => {
  joinDialog.close();
  resetSignupForm();
});

joinDialog.addEventListener("click", (event) => {
  if (event.target === joinDialog) {
    joinDialog.close();
    resetSignupForm();
  }
});

joinDialog.addEventListener("close", resetSignupForm);

let signupStep = 1;
const signupSteps = [...document.querySelectorAll(".signup-step")];
const stepDots = [...document.querySelectorAll(".step-dot")];
const stepProgress = document.querySelector(".step-progress");
const slotInputs = [...document.querySelectorAll('input[name="slot"]')];
const amountInput = document.querySelector("#amount");
const amountPointer = document.querySelector("#amount-pointer");
const amountReaction = document.querySelector("#amount-reaction");
const slotDescription = document.querySelector("#slot-description");
const subtotal = document.querySelector("#subtotal");
const paymentAmount = document.querySelector("#payment-amount");
const confirmationPending = document.querySelector("#confirmation-pending");
const confirmationConfirmed = document.querySelector("#confirmation-confirmed");
const signupNext = document.querySelector("#signup-next");
const paymentBaseUrl = "https://revolut.me/felix_augustin/pocket/7dMVYT0As2";
let paymentUrl = paymentBaseUrl;

const slotDescriptions = {
  "19:30": "Für Essen und Drinks ist gesorgt: selbstgemachte Loaded Potatoes, Tacos und Jerk Chicken vom Holzkohlegrill. Dazu gibt's Bier, Wein ohne Ende und Champagner. Sag uns einfach im Notizfeld deiner Zahlung Bescheid, wenn du vegetarisch isst oder noch Wünsche hast. Falls du bis zum 21. absagen musst, bekommst du den vollen Betrag zurück.",
  "21:30": "Du kannst nach dem Essen kommen und deine eigenen Getränke mitbringen."
};

function showSignupStep(step) {
  signupStep = step;
  joinDialog.classList.toggle("show-slot-description", step === 2);
  signupSteps.forEach((panel) => {
    panel.classList.toggle("active", Number(panel.dataset.step) === step);
  });
  stepDots.forEach((dot, index) => dot.classList.toggle("active", index + 1 <= step));
  stepProgress.setAttribute("aria-label", `Schritt ${step} von 3`);
  formStatus.textContent = "";

  if (step === 3) {
    confirmationPending.hidden = false;
    confirmationConfirmed.hidden = true;
    signupNext.textContent = "Fertig";
  } else {
    signupNext.textContent = "Weiter";
  }
}

function resetSignupForm() {
  joinForm.reset();
  savedRegistrationId = null;
  signupStep = 1;
  joinDialog.classList.remove("show-slot-description");
  signupSteps.forEach((panel) => {
    panel.classList.toggle("active", Number(panel.dataset.step) === 1);
  });
  stepDots.forEach((dot, index) => dot.classList.toggle("active", index === 0));
  stepProgress.setAttribute("aria-label", "Schritt 1 von 3");
  formStatus.textContent = "";
  signupNext.textContent = "Weiter";
  confirmationPending.hidden = true;
  confirmationConfirmed.hidden = true;
  if (amountPointer) {
    amountPointer.hidden = true;
    amountPointer.style.left = "50%";
  }
  if (amountInput) amountInput.value = "20";
  updateSlot();
}

function updateSlot() {
  const selectedSlot = document.querySelector('input[name="slot"]:checked')?.value;
  const isPaidSlot = selectedSlot === "19:30";
  if (slotDescription) slotDescription.textContent = slotDescriptions[selectedSlot] || "";
  subtotal.textContent = isPaidSlot ? "20,00 €" : "Vor Ort bezahlen";
  paymentAmount.hidden = !isPaidSlot;
  if (amountInput) amountInput.disabled = !isPaidSlot;
  if (isPaidSlot && amountInput) {
    subtotal.textContent = `${Number(amountInput.value).toFixed(2).replace(".", ",")} €`;
  }
  updatePaymentLink();
}

function updatePaymentLink() {
  const values = new FormData(joinForm);
  const firstName = String(values.get("firstName") || "").trim();
  const lastName = String(values.get("lastName") || "").trim();
  const amount = amountInput ? Number(amountInput.value) : 20;
  const note = [firstName, lastName].filter(Boolean).join(" ");
  const url = new URL(paymentBaseUrl);
  url.searchParams.set("amount", String(Math.round(amount * 100)));
  url.searchParams.set("currency", "EUR");
  if (note) url.searchParams.set("note", note);
  else url.searchParams.delete("note");
  paymentUrl = url.toString();
}

const paymentReactions = [
  "Wasser 😢",
  "Radler 🥺",
  "Bier 🤔",
  "Wein 🫡",
  "Cocktails 😎",
  "Champagner 🍾"
];

function updateAmountPointer() {
  if (!amountInput || !amountPointer) return;
  const amount = Number(amountInput.value);
  const progress = (amount - Number(amountInput.min)) / (Number(amountInput.max) - Number(amountInput.min));
  const thumbStops = [
    [229, 57, 53],
    [241, 194, 50],
    [66, 180, 106]
  ];
  const stopProgress = progress * 2;
  const stopIndex = Math.min(1, Math.floor(stopProgress));
  const localProgress = stopProgress - stopIndex;
  const start = thumbStops[stopIndex];
  const end = thumbStops[stopIndex + 1];
  const thumbColor = `rgb(${start.map((channel, index) =>
    Math.round(channel + (end[index] - channel) * localProgress)
  ).join(", ")})`;
  amountInput.style.setProperty("--thumb-color", thumbColor);
  amountPointer.hidden = false;
  const reactionIndex = Math.min(paymentReactions.length - 1, Math.floor(progress * paymentReactions.length));
  amountReaction.textContent = paymentReactions[reactionIndex];
  const sliderWidth = amountInput.getBoundingClientRect().width;
  const pointerWidth = amountPointer.getBoundingClientRect().width;
  const targetX = progress * sliderWidth;
  const halfPointer = pointerWidth / 2;
  const bubbleX = Math.max(halfPointer + 2, Math.min(sliderWidth - halfPointer - 2, targetX));
  amountPointer.style.left = `${bubbleX}px`;
  const tipX = Math.max(6, Math.min(pointerWidth - 6, targetX - bubbleX + halfPointer));
  amountPointer.style.setProperty("--pointer-tip", `${tipX}px`);
}

slotInputs.forEach((input) => input.addEventListener("change", updateSlot));
amountInput.addEventListener("input", () => {
  subtotal.textContent = `${Number(amountInput.value).toFixed(2).replace(".", ",")} €`;
  updateAmountPointer();
  updatePaymentLink();
});

["firstName", "lastName"].forEach((fieldName) => {
  joinForm.elements[fieldName]?.addEventListener("input", updatePaymentLink);
});

let savedRegistrationId = null;

async function saveRegistration() {
  if (savedRegistrationId) return;

  const values = new FormData(joinForm);
  const registration = {
    firstName: String(values.get("firstName") || "").trim(),
    lastName: String(values.get("lastName") || "").trim(),
    phone: String(values.get("phone") || "").trim(),
    slot: String(values.get("slot") || ""),
    amount: String(values.get("slot") || "") === "19:30" ? Number(values.get("amount")) : 0,
    status: "pending"
  };

  const response = await fetch("/api/registrations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(registration)
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Registrierung konnte nicht gespeichert werden.");

  savedRegistrationId = payload.id;
  localStorage.setItem("participant", JSON.stringify({ ...registration, id: payload.id, status: payload.status }));
}

joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (signupStep === 1) {
    const values = new FormData(joinForm);
    const firstName = String(values.get("firstName") || "").trim();
    const lastName = String(values.get("lastName") || "").trim();
    const phone = String(values.get("phone") || "").replace(/\D/g, "");
    const countryCode = String(values.get("countryCode") || "+49");
    const normalizedPhone = `${countryCode}${phone.replace(/^0+/, "")}`;

    if (!firstName || !lastName || phone.length < 6) {
      formStatus.textContent = "Bitte Vorname, Nachname und Telefonnummer eingeben.";
      return;
    }
    joinForm.elements.phone.value = normalizedPhone;

    showSignupStep(2);
    return;
  }

  if (signupStep === 2) {
    const selectedSlot = document.querySelector('input[name="slot"]:checked')?.value;
    signupNext.disabled = true;
    updatePaymentLink();
    try {
      await saveRegistration();
      if (selectedSlot === "19:30") {
        window.location.assign(paymentUrl);
        return;
      }
      showSignupStep(3);
    } catch (error) {
      formStatus.textContent = error.message;
    } finally {
      signupNext.disabled = false;
    }
    return;
  }

  joinDialog.close();
  resetSignupForm();
  joinButton.textContent = "bin dabei!";
  joinButton.setAttribute("aria-label", "Teilnahme angemeldet");
});


const participant = JSON.parse(localStorage.getItem("participant") || "null");
if (participant?.firstName && participant?.lastName) {
  joinButton.textContent = "bin dabei!";
  joinButton.setAttribute("aria-label", "Teilnahme anmelden");
}

const crtSnowCanvases = [
  document.querySelector("#crt-snow"),
  document.querySelector("#rifle-crt-snow")
].filter(Boolean);
const crtSnowContexts = crtSnowCanvases.map((canvas) => canvas.getContext("2d")).filter(Boolean);

if (crtSnowContexts.length) {
  const resizeSnow = () => {
    crtSnowCanvases.forEach((canvas) => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    });
  };
  resizeSnow();

  function snow(ctx) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const d = ctx.createImageData(w, h);
    const b = new Uint32Array(d.data.buffer);
    const len = b.length;

    for (let i = 0; i < len; i++) {
      b[i] = ((255 * Math.random()) | 0) << 24;
    }

    ctx.putImageData(d, 0, 0);
  }

  function animateSnow() {
    crtSnowContexts.forEach(snow);
    window.requestAnimationFrame(animateSnow);
  }

  window.addEventListener("resize", resizeSnow, { passive: true });
  animateSnow();
}

const crtCanvas = document.querySelector("#crt-canvas");
const crtImage = new Image();
crtImage.src = "wild-logo.png";

crtImage.onload = () => {
  const gl = crtCanvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false
  });
  if (!gl) return;

  const vertexShader = `
    attribute vec2 a_position;
    varying vec2 v_uv;
    void main() {
      v_uv = a_position * 0.5 + 0.5;
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  const fragmentShader = `
    precision highp float;
    varying vec2 v_uv;
    uniform sampler2D u_texture;
    uniform vec2 u_resolution;
    uniform vec2 u_imageResolution;
    uniform float u_time;

    float hash(float x) {
      return fract(sin(x * 127.1) * 43758.5453);
    }

    vec4 sampleGlyph(vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
      return texture2D(u_texture, uv);
    }

    void main() {
      float screenAspect = u_resolution.x / u_resolution.y;
      float imageAspect = u_imageResolution.x / u_imageResolution.y;
      vec2 uv = v_uv;

      if (screenAspect > imageAspect) {
        float fit = imageAspect / screenAspect;
        uv.x = (uv.x - 0.5) / fit + 0.5;
      } else {
        float fit = screenAspect / imageAspect;
        uv.y = (uv.y - 0.5) / fit + 0.5;
      }

      vec2 p = uv * 2.0 - 1.0;
      float r2 = dot(p, p);
      p *= 1.0 + 0.018 * r2 + 0.004 * r2 * r2;
      uv = p * 0.5 + 0.5;
      uv.y += 0.00045 * sin(u_time * 9.0) + 0.00018 * sin(u_time * 31.0);

      float noiseFrame = floor(u_time * 240.0);
      float noisePixel = hash(
        noiseFrame * 19.31 +
        floor(gl_FragCoord.x * 0.8) * 5.17 +
        floor(gl_FragCoord.y * 0.8) * 3.71
      );
      float fineNoise = hash(
        noiseFrame * 7.13 +
        floor(gl_FragCoord.x) * 0.91 +
        floor(gl_FragCoord.y) * 1.37
      );

      float glitchLine = floor(gl_FragCoord.y / 9.0);
      float glitchFrame = floor(u_time * 18.0);
      float glitchPick = step(
        0.76,
        hash(glitchLine * 3.17 + glitchFrame * 9.31)
      );
      float horizontalJitter =
        (hash(glitchLine + glitchFrame * 2.7) - 0.5) *
        0.065 * glitchPick;
      uv.x += horizontalJitter;

      float sweepPhase = fract(u_time * 3.1 + 0.055 * sin(u_time * 3.1));
      float sweepY = sweepPhase;
      float distanceToSweep = abs(uv.y - sweepY);
      distanceToSweep = min(distanceToSweep, 1.0 - distanceToSweep);
      float sweep = exp(-distanceToSweep * distanceToSweep * 180000.0);
      float sweep2 = exp(-pow(abs(uv.y - fract(sweepY + 0.075)) * 210.0, 2.0));
      float sweepPulse = 0.5 + 0.5 * sin(u_time * 23.0 + sin(u_time * 4.1) * 2.0);

      float ca = 0.00068;
      vec4 sr = sampleGlyph(uv + vec2(ca, 0.0));
      vec4 sg = sampleGlyph(uv);
      vec4 sb = sampleGlyph(uv - vec2(ca, 0.0));
      vec3 col = vec3(sr.r * sr.a, sg.g * sg.a, sb.b * sb.a);

      vec4 blurH = sampleGlyph(uv + vec2(1.8 * ca, 0.0));
      vec4 blurV = sampleGlyph(uv + vec2(0.0, ca * 0.55));
      col = mix(col, mix(blurH.rgb * blurH.a, blurV.rgb * blurV.a, 0.5), 0.10);

      vec2 px = 1.0 / u_imageResolution;
      float nearGlow = 0.0;
      nearGlow += sampleGlyph(uv + vec2(px.x * 2.0, 0.0)).a;
      nearGlow += sampleGlyph(uv - vec2(px.x * 2.0, 0.0)).a;
      nearGlow += sampleGlyph(uv + vec2(0.0, px.y * 2.0)).a;
      nearGlow += sampleGlyph(uv - vec2(0.0, px.y * 2.0)).a;
      nearGlow *= 0.25;

      float farGlow = 0.0;
      farGlow += sampleGlyph(uv + vec2(px.x * 6.0, 0.0)).a;
      farGlow += sampleGlyph(uv - vec2(px.x * 6.0, 0.0)).a;
      farGlow += sampleGlyph(uv + vec2(0.0, px.y * 6.0)).a;
      farGlow += sampleGlyph(uv - vec2(0.0, px.y * 6.0)).a;
      farGlow *= 0.25;

      float outerGlow = 0.0;
      outerGlow += sampleGlyph(uv + vec2(px.x * 11.0, 0.0)).a;
      outerGlow += sampleGlyph(uv - vec2(px.x * 11.0, 0.0)).a;
      outerGlow += sampleGlyph(uv + vec2(0.0, px.y * 11.0)).a;
      outerGlow += sampleGlyph(uv - vec2(0.0, px.y * 11.0)).a;
      outerGlow *= 0.25;

      col += vec3(0.94, 0.97, 1.0) * (nearGlow * 0.72 + farGlow * 0.82);
      col += vec3(0.22, 0.62, 1.0) * (nearGlow * 0.20 + outerGlow * 0.30);
      col += vec3(1.0, 0.20, 0.62) * (farGlow * 0.22 + outerGlow * 0.22);

      float tick120 = floor(u_time * 120.0);
      float tick37 = floor(u_time * 37.0);
      float tick9 = floor(u_time * 9.0);
      float tick5 = floor(u_time * 5.0);
      float tick180 = floor(u_time * 180.0);
      float micro = (hash(tick180 + 3.1) - 0.5) * 0.10;
      float mid = (hash(tick37 + 19.7) - 0.5) * 0.045;
      float slow = (hash(tick9 + 41.3) - 0.5) * 0.025;
      float beamFlutter =
        sin(u_time * 191.0 + sin(u_time * 13.0) * 2.1) * 0.018 +
        sin(u_time * 277.0 + 1.7) * 0.012 +
        sin(u_time * 331.0 + sin(u_time * 19.0)) * 0.008;

      float horizontalBandSeed = floor(u_time * 11.0);
      float horizontalBandPick = hash(horizontalBandSeed + 7.4);
      float horizontalBandPhase = fract(u_time * 11.0);
      float horizontalBandY = hash(horizontalBandSeed + 5.2);
      float horizontalBand =
        exp(-pow((uv.y - horizontalBandY) * 230.0, 2.0)) *
        step(0.58, horizontalBandPick) *
        (1.0 - smoothstep(0.01, 0.14, horizontalBandPhase));

      float verticalBandSeed = floor(u_time * 7.5);
      float verticalBandPick = hash(verticalBandSeed + 17.1);
      float verticalBandX = hash(verticalBandSeed + 13.8);
      float verticalBandPhase = fract(u_time * 7.5);
      float verticalBand =
        exp(-pow((uv.x - verticalBandX) * 260.0, 2.0)) *
        step(0.72, verticalBandPick) *
        (1.0 - smoothstep(0.01, 0.12, verticalBandPhase));

      uv.x += horizontalBand * sin(u_time * 43.0) * 0.008;
      uv.y += verticalBand * sin(u_time * 29.0) * 0.004;
      col *= 1.0 - horizontalBand * 0.16 - verticalBand * 0.10;

      float burstASeed = floor(u_time * 9.0);
      float burstAPick = hash(burstASeed + 73.2);
      float burstAPhase = fract(u_time * 9.0);
      float burstA = (1.0 - smoothstep(0.008, 0.09, burstAPhase)) * step(0.86, burstAPick);

      float burstBSeed = floor(u_time * 5.1);
      float burstBPick = hash(burstBSeed + 29.4);
      float burstBPhase = fract(u_time * 5.1);
      float burstB = (1.0 - smoothstep(0.012, 0.15, burstBPhase)) * step(0.91, burstBPick);
      float dropout = 1.0 - 0.14 * burstA - 0.10 * burstB;

      float syncSeed = floor(u_time * 6.5);
      float syncEvent = step(0.82, hash(syncSeed + 11.8));
      float syncBandY = 0.18 + 0.64 * fract(syncSeed * 0.371);
      float syncBand = exp(-pow((uv.y - syncBandY) * 360.0, 2.0));
      float tearingBand = exp(-pow((uv.y - fract(u_time * 1.15 + 0.21)) * 180.0, 2.0));
      float syncMod = 1.0 - syncEvent * syncBand * 0.25 - tearingBand * 0.08;
      uv.x += syncEvent * syncBand * sin(u_time * 83.0) * 0.012;

      float jumpPick = hash(tick5 + 91.1);
      float jumpPhase = fract(u_time * 5.0);
      float jump = 1.0 - jumpPick * 0.15 * (1.0 - smoothstep(0.0, 0.12, jumpPhase));

      float flicker = 1.0 + micro + mid + slow + beamFlutter;
      flicker *= dropout * syncMod * jump;

      float sweepMod = 1.0 + sweep * (0.32 * sweepPulse) - sweep2 * 0.08;
      col *= flicker * sweepMod;

      float trackingLine = step(
        0.995,
        hash(floor(gl_FragCoord.y / 10.0) + floor(u_time * 9.0) * 1.73)
      );
      float streak = hash(
        floor(gl_FragCoord.y / 4.0) * 5.4 + floor(u_time * 22.0)
      );
      float rgbStreak = trackingLine * smoothstep(0.28, 0.92, streak) * 0.55;
      col += vec3(
        rgbStreak * (1.4 + noisePixel * 0.9),
        rgbStreak * (noisePixel * 0.12),
        rgbStreak * (0.7 + fineNoise * 1.1)
      );

      float vignette = 1.0 - 0.12 * smoothstep(0.55, 1.65, r2);
      col *= vignette;
      float alpha = clamp(sr.a + nearGlow * 0.62 + farGlow * 0.38 + outerGlow * 0.18, 0.0, 1.0);

      float dust = smoothstep(0.45, 0.92, noisePixel) * 0.10;
      dust += (fineNoise - 0.5) * 0.035;
      float scanGrain = sin(gl_FragCoord.y * 0.72 + u_time * 31.0) * 0.006;
      float scanLine = sin(gl_FragCoord.y * 3.14159) * 0.012;
      col += vec3(0.94, 0.98, 1.0) * max(dust + scanGrain - scanLine, 0.0) * alpha;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha);
    }
  `;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexShader));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentShader));
  gl.linkProgram(program);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const timeLocation = gl.getUniformLocation(program, "u_time");
  const resolutionLocation = gl.getUniformLocation(program, "u_resolution");
  const imageResolutionLocation = gl.getUniformLocation(program, "u_imageResolution");

  const setup = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    crtCanvas.width = Math.floor(crtCanvas.clientWidth * dpr);
    crtCanvas.height = Math.floor(crtCanvas.clientHeight * dpr);
    gl.viewport(0, 0, crtCanvas.width, crtCanvas.height);
    gl.uniform2f(resolutionLocation, crtCanvas.width, crtCanvas.height);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, crtImage);
    gl.uniform1i(gl.getUniformLocation(program, "u_texture"), 0);
    gl.uniform2f(imageResolutionLocation, crtImage.naturalWidth, crtImage.naturalHeight);
  };

  const render = (now) => {
    gl.uniform1f(timeLocation, now * 0.001);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    window.requestAnimationFrame(render);
  };

  setup();
  window.addEventListener("resize", setup, { passive: true });
  window.requestAnimationFrame(render);
};

async function mountLiquidMask(parentId, svgPath) {
  const parent = document.querySelector(parentId);
  if (!parent) return;

  const processed = await toProcessedLiquidMetal(svgPath);
  const maskUrl = URL.createObjectURL(processed.pngBlob);
  const image = new Image();

  image.onload = () => {
    const mount = new ShaderMount(
      parent,
      liquidMetalFragmentShader,
      {
        u_worldWidth: 1200,
        u_worldHeight: 700,
        u_fit: 1,
        u_scale: 0.92,
        u_rotation: 0,
        u_offsetX: 0,
        u_offsetY: 0,
        u_originX: 0.5,
        u_originY: 0.5,
        u_colorBack: [0, 0, 0, 1],
        u_colorTint: [97 / 255, 97 / 255, 97 / 255, 1],
        u_image: image,
        u_repetition: 1.5,
        u_shiftRed: 0.21,
        u_shiftBlue: 0,
        u_contour: 1,
        u_softness: 0.45,
        u_distortion: 0,
        u_angle: -188,
        u_shape: 3,
        u_isImage: true
      },
      { alpha: true, antialias: false, premultipliedAlpha: false },
      0,
      0,
      2,
      8294400,
      []
    );
    liquidMounts.push(mount);
    updateRifleScene();
  };
  image.src = maskUrl;
}

mountLiquidMask("#liquid-2026", "liquid-2026.svg");
mountLiquidMask("#liquid-six", "liquid-six.svg");
mountLiquidMask("#liquid-2027", "liquid-2027.svg");

