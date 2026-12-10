import type { ProjectType } from '../../types';

export interface VagueWord {
  id: string;
  re: RegExp;
  field: string;
  ask?: string;
  options?: string[];
}

export interface Field {
  id: string;
  title: string;
  ask: string;
  options: string[];
  price: 0 | 1 | 2;
  time: 0 | 1 | 2;
  assume?: string;
}

export type Checklists = Record<ProjectType, Field[]>;
