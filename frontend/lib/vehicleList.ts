export type VehicleKind = "Bike" | "Car" | "Rickshaw" | "Electric";
export type Model = { name: string; kind: VehicleKind; fuel: "petrol" | "diesel" | "electric" };

const make = (kind: VehicleKind, fuel: Model["fuel"], names: string): Model[] => names.split(", ").map((name) => ({ name, kind, fuel }));

/** Models commonly seen in Pakistan. Anything missing can be typed in. */
export const MODELS: Model[] = [
  ...make("Bike", "petrol", "Honda CD 70, Honda CD 70 Dream, Honda Pridor, Honda CG 125, Honda CG 125S, Honda CB 125F, Honda CB 150F, Yamaha YB 125Z, Yamaha YBR 125, Yamaha YBR 125G, Suzuki GD 110S, Suzuki GS 150, Suzuki GR 150, United US 70, United US 100, United US 125, Road Prince RP 70, Road Prince Wego, Unique UD 70, Unique UD 125, Super Power SP 70"),
  ...make("Car", "petrol", "Suzuki Alto, Suzuki Mehran, Suzuki Cultus, Suzuki Wagon R, Suzuki Swift, Suzuki Bolan, Suzuki Every, Toyota Corolla, Toyota Yaris, Toyota Vitz, Toyota Passo, Toyota Aqua, Toyota Prius, Honda City, Honda Civic, Honda BR-V, Honda HR-V, Honda Vezel, Honda N-WGN, Daihatsu Mira, Daihatsu Move, Daihatsu Cuore, Nissan Dayz, Kia Picanto, Kia Stonic, Kia Sportage, Hyundai Santro, Hyundai Elantra, Hyundai Sonata, Hyundai Tucson, Changan Alsvin, Changan Karvaan, Changan Oshan X7, MG HS, MG ZS, Haval Jolion, Haval H6, Proton Saga, Proton X70, Prince Pearl"),
  ...make("Car", "diesel", "Toyota Hilux, Toyota Fortuner, Hyundai Porter, Kia Sorento Diesel"),
  ...make("Rickshaw", "petrol", "Qingqi Rickshaw, Sazgar Rickshaw, United Loader"),
  ...make("Electric", "electric", "Jolta Electric Bike, Evee Scooter, Yadea Scooter, BYD Atto 3, BYD Seal, MG4"),
];

export function searchModels(query: string, limit = 30): Model[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return MODELS.filter((m) => words.every((w) => `${m.name} ${m.kind}`.toLowerCase().replace(/-/g, "").includes(w.replace(/-/g, "")))).slice(0, limit);
}
