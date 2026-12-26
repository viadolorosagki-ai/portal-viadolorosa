export interface RayonStructure {
  name: string;
  ksps: string[];
}

export const WILAYAH_HIERARCHY: RayonStructure[] = [
  {
    name: 'Rayon I',
    ksps: ['KSP 1', 'KSP 2'],
  },
  {
    name: 'Rayon II',
    ksps: ['KSP 1', 'KSP 2'],
  },
  {
    name: 'Rayon III',
    ksps: ['KSP 1', 'KSP 2'],
  },
  {
    name: 'Rayon IV',
    ksps: ['KSP 1', 'KSP 2', 'KSP 3'],
  },
];

export function getKspsByRayon(rayonName: string): string[] {
  const found = WILAYAH_HIERARCHY.find((r) => r.name === rayonName);
  return found ? found.ksps : [];
}

export function getAllWilayahOptions(): string[] {
  return WILAYAH_HIERARCHY.flatMap((r) => r.ksps.map((k) => `${r.name} · ${k}`));
}
