// Type declarations for @plot-passport/engine.

export type Position = [number, number];
export type Ring = Position[];
export type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'MultiPoint'; coordinates: Position[] }
  | { type: 'Polygon'; coordinates: Ring[] }
  | { type: 'MultiPolygon'; coordinates: Ring[][] }
  | { type: 'LineString'; coordinates: Position[] };

export type Lang = 'en' | 'fr';
export type Level = 'error' | 'warning' | 'info';

export interface Issue {
  level: Level;
  code: string;
  params: Record<string, unknown>;
  message: string;
  fix?: string;
  plots?: number[];
  overlapM2?: number;
  part?: number;
}

export interface Producer { name?: string; country?: string; ref?: string; role?: string }

/** A plot as files describe it: what the checks and the EU export work on. */
export interface Plot {
  id?: string;
  externalId?: string;
  name?: string;
  producer?: Producer;
  commodity?: string;
  declaredArea?: number | string;
  geometry: Geometry | null;
  method?: string;
  evidence?: { accuracies?: number[] };
}

export interface ParseResult { format: string; plots: Plot[]; problems: { code: string; row?: number }[] }

export const RULES_VERSION: string;
export const EUDR: {
  decimals: number; pointMaxHa: number; minAreaHa: number; maxFileBytes: number;
  maxProducersPerCommodity: number; maxProducersPerStatement: number; properties: string[];
};
export const COMMODITIES: string[];
export const RULES: { code: string; level: Level; kind: 'eu' | 'field' | 'batch' | 'file'; fix?: string }[];
export const SAFE_FIXES: string[];
export const REVIEWED_FIXES: string[];

export function parseAny(text: string, filename?: string): ParseResult;
export function parseGeoJSON(input: string | object): ParseResult;
export function parseKML(text: string): ParseResult;
export function parseGPX(text: string): ParseResult;
export function parseCSV(text: string): ParseResult;
export function parseWKT(text: string): ParseResult;
export function parseCoordinate(text: string): number;
export function checkGeometry(geometry: Geometry, opts?: { country?: string; splitHolesOnExport?: boolean }): Issue[];
export function checkPlot(plot: Plot, opts?: { multiProducer?: boolean; preferPoints?: boolean; splitHolesOnExport?: boolean }): Issue[];
export function checkBatch(plots: Plot[], opts?: { maxPairs?: number }): Issue[];
export function issue(level: Level, code: string, params?: Record<string, unknown>, extra?: object): Issue;
export function repairPlot(plot: Plot, fixes: string[], opts?: { tolerance?: number; utm?: { zone: number; south?: boolean } }): { plot: Plot; changes: { fix: string; params: object }[] };
export function areaHa(geometry: Geometry): number;
export function centroid(geometry: Geometry): Position;
export function bbox(geometry: Geometry): [number, number, number, number];
export function distance(a: Position, b: Position): number;
export function rewind(geometry: Geometry): Geometry;
export function round6(x: number): number;
export function utmToLonLat(easting: number, northing: number, zone: number, south?: boolean): Position;
export function fmtArea(ha: number, lang?: Lang): string;

export function describe(issue: { code: string; params?: object }, lang?: Lang): string;
export function describeChange(change: { fix: string; params?: object }, lang?: Lang): string;
export function fixLabel(fix: string, lang?: Lang): string;
export function fmtNumber(n: number, lang?: Lang, digits?: number): string;
export function fmtBytes(n: number): string;
export const LANGS: Lang[];
export const COUNTRY_NAMES: Record<string, string>;
export const COUNTRY_NAMES_FR: Record<string, string>;

export function overlapAreaExact(a: Geometry, b: Geometry): number;
export function candidatePairs(boxes: [number, number, number, number][]): [number, number][];
export function splitAroundHoles(geometry: Geometry): Geometry | null;
export function setBorders(data: { countries: Record<string, number[][][][]> }): void;
export function borderDistanceKm(country: string, point: Position): number | null;

// Records
export interface PlotEvent { v?: 2; plot: string; seq: number; ts: number; type: string; by: string; data: any; prev: string; hash: string }
export interface PlotRecord { id: string; events: PlotEvent[]; conflictOf?: string; localId?: string }
export type PeopleBook = Record<string, { name: string; salt: string }>;
export interface Register { format: 'plot-passport-register'; version: number; plots: PlotRecord[]; people: PeopleBook }

export const FORMAT: 'plot-passport';
export const REGISTER_FORMAT: 'plot-passport-register';
export const VERSION: 2;
export const GENESIS: string;
export const EVENT_TYPES: string[];
export const METHODS: string[];
export const SIDES: string[];
export const NOTICE: string;
export const COSIGN_CONTEXT: string;

export function personRef(d: { name: string; salt: string }): string;
export function ensurePerson(people: PeopleBook, name: string): string;
export function nameOf(people: PeopleBook | undefined, ref: string): string;
export function erasePerson(people: PeopleBook, ref: string): boolean;
export function newPlotId(country?: string): string;
export function createPlot(data: any, opts?: { id?: string; by?: string; ts?: number; people?: PeopleBook }): PlotRecord;
export function record(plot: PlotRecord, type: string, data: any, opts?: { by?: string; ts?: number; people?: PeopleBook }): PlotEvent;
export function verifyChain(plot: PlotRecord): { ok: boolean; version?: 1 | 2; count: number; brokenAt: number | null; reason: string | null; head: string | null };
export function derivePlot(plot: PlotRecord, people?: PeopleBook): any;
export function asGeoPlot(state: any): Plot;
export function checkRecord(state: any, opts?: object): Issue[];
export function isReady(state: any, issues?: Issue[]): boolean;
export function evidenceSummary(state: any): { items: { key: string; ok: boolean; params: object }[]; score: number; of: number };
export function refsOf(plot: PlotRecord): string[];
export function issuePassport(plot: PlotRecord, opts?: { identity?: Identity; people?: PeopleBook; disclose?: boolean | string[]; issuedAt?: string }): Promise<any>;
export function verifyPassport(input: string | object, opts?: { directory?: object }): Promise<any>;
export function emptyRegister(): Register;
export function exportRegister(reg: Register, opts?: { people?: boolean }): Register & { exportedAt: string };
export function mergeInto(reg: Register, incoming: object): { added: string[]; updated: string[]; unchanged: string[]; conflicts: { id: string; divergedAt: number }[]; rejected: { id: string; reason: string }[]; people: number };
export function conflictsOf(reg: Register): { theirs: PlotRecord; ours: PlotRecord }[];
export function resolveConflict(reg: Register, localId: string, choice: 'ours' | 'theirs', opts?: object): PlotRecord;
export function migratePlot(v1: PlotRecord, people: PeopleBook): PlotRecord;
export function registerCSV(plots: PlotRecord[], people?: PeopleBook): string;
export function averageFixes(fixes: { lat: number; lon: number; acc?: number; t?: number }[]): { lat: number; lon: number; acc?: number; n: number } | null;
export function thinTrack<T extends { lat: number; lon: number }>(fixes: T[], minStep?: number): T[];
export function trimWarmup<T extends { acc?: number }>(fixes: T[], target: number): T[];
export function medianSpeed(fixes: { lat: number; lon: number; t: number }[]): number;
export function polygonFromFixes(fixes: { lat: number; lon: number }[], simplifyMetres?: number): Geometry;
export function fingerprint(hex: string): string;

// EU files
export function toEudrGeoJSON(plots: Plot[], opts?: { layout?: 'multi' | 'single'; producerNames?: boolean; placeNames?: boolean; splitHoles?: boolean }): object;
export function fileReport(plots: Plot[], opts?: object): { text: string; bytes: number; tooBig: boolean; errors: number; issues: Issue[]; producers: number; ready: boolean; featureCount: number };
export function planStatements(plots: Plot[], opts?: { maxBytes?: number; maxProducers?: number }): { name: string; country: string; commodity: string; plots: Plot[]; bytes: number; producers: number; part: number; tooBig: boolean }[];
export function evidencePack(opts: { name?: string; plots: PlotRecord[]; people?: PeopleBook; identity?: Identity; layout?: string; producerNames?: boolean; disclose?: boolean | string[]; generatedAt?: string }): Promise<{ bytes: Uint8Array; manifest: any }>;
export function makeZip(files: { name: string; data: string | Uint8Array }[], when?: Date): Uint8Array;

// QR payloads
export function compactPassport(doc: any, identity?: Identity): Promise<string>;
export function readCompactPassport(text: string): Promise<any>;
export function extractPayload(text: string): string;
export function cosignRequest(plot: PlotRecord, opts?: { seq?: number; person?: string; people?: PeopleBook } | number): string;
export function readCosignRequest(text: string): { plotId: string; seq: number; event: string; areaHa: number; geometry: Geometry | null; place: string; commodity: string; person: { name: string; salt: string } | null };
export function signCosign(identity: Identity, request: string, opts?: { name?: string; signedAt?: string }): Promise<string>;
export function readCosign(text: string): Promise<any>;
export function acceptCosign(plot: PlotRecord, answer: string, opts?: { people?: PeopleBook; by?: string; ts?: number }): Promise<PlotEvent>;

// Keys
export interface Identity { name?: string; organisation?: string; keyId: string; publicJwk: JsonWebKey; privateKey: CryptoKey; privateJwk?: JsonWebKey; createdAt?: string }
export function generateIdentity(opts?: { name?: string; organisation?: string; extractable?: boolean }): Promise<Identity>;
export function identityFromJwk(privateJwk: JsonWebKey, meta?: object): Promise<Identity>;
export function keyFingerprint(jwk: JsonWebKey): string;
export function signText(identity: Identity, text: string): Promise<string>;
export function verifyText(publicJwk: JsonWebKey, signature: string, text: string): Promise<boolean | null>;
export function deriveDataKey(passphrase: string, saltB64: string): Promise<CryptoKey>;
export function encryptJSON(key: CryptoKey, value: unknown): Promise<{ alg: 'A256GCM'; iv: string; ct: string }>;
export function decryptJSON(key: CryptoKey, box: { iv: string; ct: string }): Promise<any>;
export function sha256(text: string | Uint8Array): string;
export function canonical(value: unknown): string;
export function createDirectory(org: { name: string; country?: string; website?: string }): any;
export function addKey(dir: any, entry: { publicKey: JsonWebKey; holder?: string; role?: string; added?: string }): string;
export function revokeKey(dir: any, keyId: string, opts?: { date?: string; reason?: string }): any;
export function signDirectory(dir: any, identity: Identity, issuedAt?: string): Promise<any>;
export function verifyDirectory(doc: any): Promise<{ ok: boolean; keyId?: string; organisation?: any; problems: string[] }>;
export function lookupKey(doc: any, keyId: string, signedAt?: string): { status: 'listed' | 'revoked' | 'revoked-later' | 'unknown'; holder?: string; organisation?: string; revokedAt?: string };

/** Demo plots; `site` moves the cocoa plots to another [lon, lat] anchor. */
export function samplePlots(site?: [number, number]): any[];
export const SOUBRE: [number, number];
export const MBALE: [number, number];
export function sampleRegister(by?: string): Register;
export function messyGeoJSON(): object;
export const ENGINE_VERSION: string;
