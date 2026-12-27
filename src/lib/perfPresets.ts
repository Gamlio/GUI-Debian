import type { ColorGradeParams } from "./types";

export interface DisplayColorPresetItem {
  id: string;
  name: string;
  params: ColorGradeParams;
}

export const DISPLAY_COLOR_PRESETS: DisplayColorPresetItem[] = [
  {
    id: "cinema",
    name: "Cinema",
    params: {
      presetId: "cinema",
      kelvin: 6400,
      gamma: 0.96,
      contrast: 1.08,
      blackLift: 0,
      filmicSCurve: 0.45,
      whiteCeiling: 0.98,
      redGain: 1.01,
      greenGain: 1.0,
      blueGain: 0.98,
    },
  },
  {
    id: "anime",
    name: "HDR Sống động",
    params: {
      presetId: "anime",
      kelvin: 6700,
      gamma: 1.04,
      contrast: 1.12,
      blackLift: 0.01,
      filmicSCurve: 0.28,
      whiteCeiling: 1.0,
      redGain: 1.03,
      greenGain: 1.0,
      blueGain: 1.04,
    },
  },
  {
    id: "fps",
    name: "Game FPS",
    params: {
      presetId: "fps",
      kelvin: 6600,
      gamma: 1.16,
      contrast: 1.04,
      blackLift: 0.14,
      filmicSCurve: 0,
      whiteCeiling: 1.0,
      redGain: 1.02,
      greenGain: 1.02,
      blueGain: 1.0,
    },
  },
  {
    id: "rpg",
    name: "Game RPG",
    params: {
      presetId: "rpg",
      kelvin: 6500,
      gamma: 1.05,
      contrast: 1.1,
      blackLift: 0.02,
      filmicSCurve: 0.35,
      whiteCeiling: 1.0,
      redGain: 1.02,
      greenGain: 1.01,
      blueGain: 1.01,
    },
  },
  {
    id: "srgb",
    name: "sRGB 6500K",
    params: {
      presetId: "srgb",
      kelvin: 6500,
      gamma: 1.0,
      contrast: 1.0,
      blackLift: 0,
      filmicSCurve: 0,
      whiteCeiling: 1.0,
      redGain: 1.0,
      greenGain: 1.0,
      blueGain: 1.0,
    },
  },
  {
    id: "coding",
    name: "Code 5900K",
    params: {
      presetId: "coding",
      kelvin: 5900,
      gamma: 0.99,
      contrast: 1.0,
      blackLift: 0,
      filmicSCurve: 0,
      whiteCeiling: 0.96,
      redGain: 1.0,
      greenGain: 1.0,
      blueGain: 0.98,
    },
  },
  {
    id: "research",
    name: "Giấy ấm 4800K",
    params: {
      presetId: "research",
      kelvin: 4800,
      gamma: 0.98,
      contrast: 0.96,
      blackLift: 0,
      filmicSCurve: 0,
      whiteCeiling: 0.93,
      redGain: 1.0,
      greenGain: 0.99,
      blueGain: 0.96,
    },
  },
  {
    id: "manga",
    name: "Đọc sách 5300K",
    params: {
      presetId: "manga",
      kelvin: 5300,
      gamma: 0.98,
      contrast: 1.04,
      blackLift: 0,
      filmicSCurve: 0.1,
      whiteCeiling: 0.95,
      redGain: 1.0,
      greenGain: 1.0,
      blueGain: 0.98,
    },
  },
  {
    id: "night_book",
    name: "Đêm 3400K",
    params: {
      presetId: "night_book",
      kelvin: 3400,
      gamma: 0.95,
      contrast: 0.95,
      blackLift: 0,
      filmicSCurve: 0,
      whiteCeiling: 0.88,
      redGain: 1.0,
      greenGain: 0.97,
      blueGain: 0.92,
    },
  },
  {
    id: "matte",
    name: "Chống chói",
    params: {
      presetId: "matte",
      kelvin: 4300,
      gamma: 0.94,
      contrast: 0.92,
      blackLift: 0,
      filmicSCurve: 0,
      whiteCeiling: 0.82,
      redGain: 1.0,
      greenGain: 0.98,
      blueGain: 0.94,
    },
  },
];

export const POWER_PROFILES = [
  { id: 0, name: "Tiết kiệm", short: "Eco" },
  { id: 1, name: "Cân bằng", short: "Balanced" },
  { id: 2, name: "Hiệu năng cao", short: "Boost" },
];

export const CPU_GOVERNORS = [
  { id: "powersave", name: "Tiết kiệm (powersave)" },
  { id: "schedutil", name: "Thông minh (schedutil)" },
  { id: "ondemand", name: "Tự động (ondemand)" },
  { id: "performance", name: "Tối đa (performance)" },
];

export const EQ_FREQS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];

export const EQ_PRESETS: { id: string; name: string; bands: number[] }[] = [
  { id: "flat", name: "Cân bằng", bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: "cinema", name: "Xem phim", bands: [4, 3.5, 2, 0.5, -0.5, 0, 1.5, 2.5, 3, 2] },
  { id: "fps", name: "FPS", bands: [-2, -1.5, 0, 1.5, 2.5, 3.5, 4.5, 4, 2.5, 1] },
  { id: "music", name: "Âm nhạc", bands: [3.5, 2.5, 1, 0, -0.5, 0.5, 2, 3, 3.5, 2.5] },
  { id: "voice", name: "Giọng nói", bands: [-2, -1, 0, 2, 3.5, 3.5, 2, 0.5, -1, -1.5] },
  { id: "night", name: "Đêm êm", bands: [-3, -2, -0.5, 0.5, 1, 0.5, -1, -2, -3, -3.5] },
  { id: "bass", name: "Tăng Bass", bands: [6, 5, 3.5, 1.5, 0, 0, 0.5, 1, 1.5, 1] },
];
