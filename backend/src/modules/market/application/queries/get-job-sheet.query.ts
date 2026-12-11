import { Injectable } from '@nestjs/common';
import { RomeCode } from 'src/shared/domain/rome-code';
import { groupWorkContexts, JobSheet, transitionLabels, WorkContextGroup } from '../../domain/job-sheet';
import { MarketReadModel } from '../ports/market.read-model';

export interface JobSheetView {
  code: string;
  label: string;
  definition: string | null;
  access: string | null;
  appellations: string[];
  executive: boolean;
  regulated: boolean;
  transitions: string[];
  /** Faux tant que le pipeline n'a pas encore détaillé la fiche : les listes ci-dessous sont alors vides. */
  detailed: boolean;
  skills: string[];
  workContexts: WorkContextGroup[];
  interests: string[];
  themes: string[];
  /** Date de la dernière lecture de l'API ROME, ISO 8601. */
  updatedAt: string | null;
}

export interface JobSheetResult {
  romeCode: string;
  /** `null` si le référentiel n'a pas (encore) cette fiche. */
  sheet: JobSheetView | null;
}

/** Fiche ROME 4.0 d'un métier : définition, accès, compétences, contextes. */
@Injectable()
export class GetJobSheetQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown }): Promise<JobSheetResult> {
    const rome = RomeCode.create(input.rome);
    const sheet = await this.market.jobSheet(rome.value);
    return { romeCode: rome.value, sheet: sheet === null ? null : toJobSheetView(sheet) };
  }
}

export function toJobSheetView(sheet: JobSheet): JobSheetView {
  return {
    code: sheet.code,
    label: sheet.label,
    definition: sheet.definition,
    access: sheet.access,
    appellations: sheet.appellations,
    executive: sheet.executive,
    regulated: sheet.regulated,
    transitions: transitionLabels(sheet.transitions),
    detailed: sheet.detailsSeenAt !== null,
    skills: [...new Set(sheet.keySkills.map((skill) => skill.label))],
    workContexts: groupWorkContexts(sheet.workContexts),
    interests: sheet.interests,
    themes: sheet.themes,
    updatedAt: (sheet.seenAt ?? sheet.detailsSeenAt)?.toISOString() ?? null,
  };
}
