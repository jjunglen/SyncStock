import { PiArmchair, PiBaseballCap, PiBoot, PiCards, PiCardsThree, PiCouch, PiHighHeel, PiHoodie, PiLamp, PiMedal, PiPackage, PiPants, PiRug, PiSneaker, PiSneakerMove, PiTShirt } from "react-icons/pi";
import { isAisle, kindsOf } from "./items.js";

// What the preview (preview.jsx) offers to pick from

// What a store has, as the preview needs it
export const previewKinds = (stock) =>
  kindsOf(stock).slice(0, 6).map(([key, label]) => {
    const here = stock.filter((i) => i.kind === key && i.photos[0]);
    const order = new Map(here.filter((i) => i.size).map((i) => [i.size, i.order]));
    return {
      key,
      label,
      sizes: isAisle(key) ? [] : [...order.keys()].sort((a, b) => order.get(a) - order.get(b)),
      items: here.map((i) => ({ id: i.id, name: i.name, size: i.size, price: i.price, photo: i.photos[0] })),
    };
  }).filter((k) => k.items.length);

const men = (n) => `${n}M/${n + 1.5}W`;
const sample = (list) => list.map(([icon, name, price]) => ({ id: name, name, price, icon }));
export const SAMPLE_KINDS = [
  { key: "shoe", label: "Shoes", sizes: [7, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12].map(men), items: sample([[PiSneaker, "Low-top classic", 110], [PiSneakerMove, "Everyday runner", 140], [PiBoot, "Leather boot", 220], [PiHighHeel, "Evening heel", 130]]) },
  { key: "cloth", label: "Clothing", sizes: ["S", "M", "L", "XL", "XXL"], items: sample([[PiHoodie, "Heavyweight hoodie", 180], [PiTShirt, "Vintage tee", 60], [PiPants, "Track pants", 90], [PiBaseballCap, "Fitted cap", 50]]) },
  { key: "cards", label: "Trading cards", sizes: [], items: sample([[PiCards, "Holo rookie card", 95], [PiPackage, "Booster box", 160], [PiMedal, "Graded classic", 240], [PiCardsThree, "Starter pack", 30]]) },
  { key: "home", label: "Home", sizes: [], items: sample([[PiLamp, "Mid-century lamp", 120], [PiArmchair, "Lounge chair", 480], [PiRug, "Wool rug", 210], [PiCouch, "Two-seat sofa", 640]]) },
];
