import { Injectable } from '@nestjs/common';
import { buildJobTree, JobTreeGrandDomain } from '../../domain/job-tree';
import { MarketReadModel } from '../ports/market.read-model';

export interface JobTree {
  grandDomains: JobTreeGrandDomain[];
}

/**
 * Arbre des métiers qui ont des offres ouvertes, pour le filtre par métier de
 * l'app : grands domaines > domaines professionnels > métiers, avec leurs
 * effectifs. Toute la France, quel que soit le filtre de région choisi.
 */
@Injectable()
export class GetJobTreeQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(): Promise<JobTree> {
    const [referential, counts] = await Promise.all([this.market.romeReferential(), this.market.openOffersByRome()]);
    return { grandDomains: buildJobTree(referential, counts) };
  }
}
