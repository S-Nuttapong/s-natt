export type Mode = 'now' | 'later';
export type Modes<T> = Record<Mode, T>;
export type Point = [number, number];
export type Limit = {
  per: number;
  max: number;
  text: string;
  name?: string;
  word?: string;
  near?: string;
  turns?: string;
};
export type Need = {
  per: number;
  text: string;
  digits: number;
  up?: boolean;
  low?: string;
  one?: string;
};
export interface Part {
  id: string;
  in: Mode | 'both';
  at: Point;
  then?: Point;
  instead?: string;
  title: string;
  sub: string;
  does: string;
  why: string;
  stops?: string;
  when?: string;
  files?: string[];
  outside?: string;
  later?: { sub: string };
  limit?: Limit;
  need?: Need;
}
export type Meter = Pick<Part, 'id' | 'in' | 'title' | 'limit' | 'need'>;
export interface System {
  slug: string;
  title: string;
  demo: string;
  line: string;
  target: string;
  load: { label: string; min: number; max: number; start: number };
  cols: Modes<number>;
  lanes: Modes<{ label: string; at: [number, number, number, number] }[]>;
  parts: Part[];
  flow: Modes<[string, string, string][]>;
  links: Modes<[string, string][]>;
  choices: [string, string][];
  sums: [string, string | number, string, string?][];
}
export type Drawing = System & { phone: Modes<(string | null)[][]> };
