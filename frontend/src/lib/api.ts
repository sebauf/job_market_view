// Verrou : ce module lit la session et signe le jeton interne avec
// BACKEND_AUTH_SECRET. Importé par erreur depuis un composant client, il ferait
// échouer le build au lieu d'embarquer ce code dans le navigateur.
import 'server-only';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import type { components } from './api-types';
import { signInternalToken } from './internal-token';

/**
 * Client de l'API backend — seul chemin d'accès aux données, comme dans
 * item_scrapper : le frontend n'ouvre aucune connexion MongoDB, et tous les
 * appels partent du serveur Next (Server Components), jamais du navigateur. Le
 * backend est un Service ClusterIP sans Ingress, injoignable de l'extérieur.
 *
 * Chaque appel porte l'identité de l'utilisateur connecté, sous la forme d'un
 * jeton interne signé (cf. `internal-token.ts`).
 *
 * Les types viennent de `api-types.ts`, généré depuis le contrat OpenAPI du
 * backend (`npm run gen:api`) : une réponse qui changerait de forme casse la
 * compilation plutôt que l'affichage.
 */

type Schemas = components['schemas'];

export type OfferSummary = Schemas['OfferSummaryResponse'];
export type OfferDetail = Schemas['OfferDetailResponse'];
export type OfferSearchResult = Schemas['OfferSearchResponse'];
export type OfferFacets = Schemas['OfferFacetsResponse'];
export type Interpretation = Schemas['InterpretationResponse'];
export type Salary = Schemas['SalaryResponse'];
export type ContractShare = Schemas['ContractShareResponse'];
export type MarketOverview = Schemas['MarketOverviewResponse'];
export type TopJob = Schemas['TopJobResponse'];
export type TopJobs = Schemas['TopJobsResponse'];
export type SalaryTrend = Schemas['SalaryTrendResponse'];
export type SalaryTrendPoint = Schemas['SalaryTrendPointResponse'];
export type RegionBreakdown = Schemas['RegionBreakdownResponse'];
export type RegionRow = Schemas['RegionResponse'];
export type MarketFilters = Schemas['MarketFiltersResponse'];
export type JobTree = Schemas['JobTreeResponse'];
export type JobTreeGrandDomain = Schemas['JobTreeGrandDomainResponse'];
export type JobTreeDomain = Schemas['JobTreeDomainResponse'];
export type JobTreeJob = Schemas['JobTreeJobResponse'];
export type JobSheet = Schemas['JobSheetResponse'];
export type JobSheetResult = Schemas['JobSheetResultResponse'];
export type JobseekersBreakdown = Schemas['JobseekersBreakdownResponse'];
export type JobseekersFigures = Schemas['JobseekersFiguresResponse'];
export type JobProfile = Schemas['JobProfileResponse'];
export type JobBridges = Schemas['JobBridgesResponse'];
export type Bridge = Schemas['BridgeResponse'];
export type MarketHistory = Schemas['MarketHistoryResponse'];
export type MarketHistoryPoint = Schemas['MarketHistoryPointResponse'];
export type HiringCompanies = Schemas['HiringCompaniesResponse'];
export type HiringCompaniesDepartement = Schemas['HiringCompaniesDepartementResponse'];
export type JobAccess = Schemas['JobAccessResponse'];
export type JobAccessDepartement = Schemas['JobAccessDepartementResponse'];
export type ProfileKind = Schemas['ProfileKindResponse'];
export type ProfileItem = Schemas['ProfileItemResponse'];
export type DailyFigures = Schemas['DailyFiguresResponse'];
export type DailySnapshot = Schemas['DailySnapshotResponse'];
export type DepartementBreakdown = Schemas['DepartementBreakdownResponse'];
export type DepartementStats = Schemas['DepartementStatsResponse'];
export type DailyJobs = Schemas['DailyJobsResponse'];
export type DailyJob = Schemas['DailyJobResponse'];
export type DailyHistory = Schemas['DailyHistoryResponse'];
export type DailyHistoryPoint = Schemas['DailyHistoryPointResponse'];

const BASE_URL = process.env.BACKEND_URL ?? 'http://localhost:3001';
const API = `${BASE_URL}/api/v1`;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ApiErrorBody {
  code?: string;
  message?: string | string[];
}

async function toApiError(response: Response, path: string): Promise<ApiError> {
  let body: ApiErrorBody = {};
  try {
    body = (await response.json()) as ApiErrorBody;
  } catch {
    // Réponse non JSON (502 d'un proxy, backend indisponible) : on garde le statut.
  }
  const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
  return new ApiError(response.status, body.code ?? null, message ?? `${path} → HTTP ${response.status}`);
}

/**
 * `no-store` : les agrégats sont déjà mis en cache par le backend (10 min) ;
 * un second cache ici retarderait l'affichage des données de la nuit sans
 * rien économiser de notable.
 */
async function request<T>(path: string): Promise<T> {
  const response = await fetch(API + path, { cache: 'no-store', headers: await authorization() });
  if (!response.ok) throw await toApiError(response, path);
  return (await response.json()) as T;
}

/**
 * En-tête `Authorization` au nom de l'utilisateur de la session. Sans session,
 * on renvoie vers la connexion plutôt que d'appeler le backend pour un 401
 * certain (le middleware l'empêche normalement ; ce garde couvre le cas où il
 * serait contourné ou mal configuré).
 */
async function authorization(): Promise<{ authorization: string }> {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) redirect('/login');

  const secret = process.env.BACKEND_AUTH_SECRET;
  if (!secret) throw new Error('BACKEND_AUTH_SECRET est requise pour appeler le backend.');

  return { authorization: `Bearer ${signInternalToken(email, secret)}` };
}

/** `?a=1&b=2` sans les valeurs absentes ; chaîne vide s'il ne reste rien. */
function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export interface Scope {
  rome?: string | null;
  region?: string | null;
}

export function getOverview(scope: Scope = {}): Promise<MarketOverview> {
  return request(`/market/overview${query({ rome: scope.rome, region: scope.region })}`);
}

export function getTopJobs(params: { region?: string | null; limit?: number } = {}): Promise<TopJobs> {
  return request(`/market/jobs${query(params)}`);
}

export function getSalaryTrend(scope: Scope = {}): Promise<SalaryTrend> {
  return request(`/market/salary-trend${query({ rome: scope.rome, region: scope.region })}`);
}

export function getRegions(params: { rome?: string | null } = {}): Promise<RegionBreakdown> {
  return request(`/market/regions${query(params)}`);
}

export function getFilters(): Promise<MarketFilters> {
  return request('/market/filters');
}

/** Grands domaines > domaines > métiers qui ont des offres ouvertes (filtre par métier). */
export function getJobTree(): Promise<JobTree> {
  return request('/market/job-tree');
}

/** Fiche ROME 4.0 d'un métier (définition, accès, compétences) ; `sheet` nulle si le référentiel ne l'a pas. */
export function getJobSheet(rome: string): Promise<JobSheetResult> {
  return request(`/market/job-sheet${query({ rome })}`);
}

/** Offres et demandeurs d'emploi d'un métier par département, dernier trimestre publié par France Travail. */
export function getJobseekers(rome: string): Promise<JobseekersBreakdown> {
  return request(`/market/jobseekers${query({ rome })}`);
}

/** Ce que demandent les offres ouvertes d'un métier : compétences, qualités, permis, langues, expérience, horaires. */
export function getJobProfile(rome: string): Promise<JobProfile> {
  return request(`/market/job-profile${query({ rome })}`);
}

/** Passerelles de reconversion d'un métier, chiffres de la France ou d'un département. */
export function getJobBridges(rome: string, departement: string | null = null): Promise<JobBridges> {
  return request(`/market/job-bridges${query({ rome, departement })}`);
}

/** Le marché du métier depuis 2021 selon France Travail ; France (départements collectés) si `departement` est nul. */
export function getMarketHistory(rome: string, departement: string | null = null): Promise<MarketHistory> {
  return request(`/market/history${query({ rome, departement })}`);
}

/** Le marché caché du métier : entreprises susceptibles de recruter (La Bonne Boite) par département. */
export function getHiringCompanies(rome: string): Promise<HiringCompanies> {
  return request(`/market/hiring-companies${query({ rome })}`);
}

/** Chances de retour à l'emploi des demandeurs qui recherchent ce métier, par département. */
export function getJobAccess(rome: string): Promise<JobAccess> {
  return request(`/market/job-access${query({ rome })}`);
}

/** Périmètre de la photographie quotidienne : métier, département, les deux ou aucun. */
export interface DailyScope {
  rome?: string | null;
  departement?: string | null;
}

export function getDailySnapshot(scope: DailyScope = {}): Promise<DailySnapshot> {
  return request(`/market/daily/snapshot${query({ rome: scope.rome, departement: scope.departement })}`);
}

export function getDepartements(params: { rome?: string | null } = {}): Promise<DepartementBreakdown> {
  return request(`/market/daily/departements${query(params)}`);
}

export function getDailyJobs(params: { departement?: string | null; limit?: number } = {}): Promise<DailyJobs> {
  return request(`/market/daily/jobs${query(params)}`);
}

export function getDailyHistory(scope: DailyScope & { days?: number } = {}): Promise<DailyHistory> {
  return request(`/market/daily/history${query({ rome: scope.rome, departement: scope.departement, days: scope.days })}`);
}

/** `queryString` est produit par `buildOfferQueryString` (lib/search-params.ts), donc déjà normalisé. */
export function searchOffers(queryString: string): Promise<OfferSearchResult> {
  return request(`/offers${queryString}`);
}

/**
 * Nombre d'offres que donnerait chaque choix des filtres, pour la recherche
 * `queryString` (mêmes paramètres que `searchOffers`, page ignorée).
 */
export function getOfferFacets(queryString: string): Promise<OfferFacets> {
  return request(`/offers/facets${queryString}`);
}

/**
 * Filtres déduits d'une question en langage naturel par le modèle local du
 * backend (`ApiError` 503 s'il est éteint ou muet, 400 si la question est
 * vide ou trop longue). Ne cherche aucune offre.
 */
export function interpretQuestion(question: string): Promise<Interpretation> {
  return request(`/offers/interpret${query({ question })}`);
}

/** `null` si l'offre est inconnue ou l'identifiant mal formé — les autres erreurs remontent. */
export async function getOffer(id: string): Promise<OfferDetail | null> {
  try {
    return await request<OfferDetail>(`/offers/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}
