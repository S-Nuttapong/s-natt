import lit from './lit-algo';
import board from './grind-house';
import thai from './thai-typo-fixer';
import ai from './ai-result';
import sorter from './work-sorter';
import site from './this-site';
import phone from './phone.json';
import type { Drawing } from './types';

export const SYSTEMS: Drawing[] = [site, lit, board, thai, ai, sorter].map((system) => ({
  ...system,
  phone: phone[system.slug as keyof typeof phone],
}));
