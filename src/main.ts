import "./style.css";
import { installMist } from "./atmosphere";
import { Game } from "./game";
import { loadPhotos } from "./photos";
import { QUALITY, guessQuality, loadQualityChoice } from "./quality";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App saknas");
const label = app.querySelector<HTMLElement>("#loading-text");

installMist();
const choice = loadQualityChoice();
const quality = choice === "auto" ? guessQuality() : choice;
loadPhotos(QUALITY[quality].maxTexture, (done) => {
  if (label) label.textContent = `Laddar ${Math.round(done * 100)} %`;
}).then(
  () => new Game(app, quality, choice),
  (error) => {
    console.error(error);
    if (label) label.textContent = "Spelet kunde inte laddas. Kontrollera nätet och ladda om sidan.";
  },
);
