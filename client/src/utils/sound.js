// soundManager.js
import star from "../assets/Sounds/star.mp3";

const starAudio = new Audio();
starAudio.preload = "none";
starAudio.src = star;

export { starAudio };