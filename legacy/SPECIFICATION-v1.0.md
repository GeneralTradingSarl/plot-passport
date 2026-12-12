> **Note, 12 December 2026.** This is the original v1.0 draft, kept as written. Since version 2, Plot Passport is entirely free and open source: the tiers proposed in section 24.2 are not used. The current format and rules are documented in the app, on the developers page.

# Plot Passport: Product and Technical Specification

| | |
|---|---|
| Document | Full specification of the Plot Passport field app, web console, public website, verification service and developer tools |
| Version | 1.0 (draft for review) |
| Date | 12 December 2026 |
| Product state | Version 1.0.1 of the offline app, engine and command line is built and tested (42 unit and command-line tests, 28 browser steps). Nothing is published publicly. |
| Language | English |
| Status of facts | Every external rule, limit and price below names its source and the date it was read. Items marked **[verify]** could not be confirmed while writing and must be checked before they are relied on. |

---

## Contents

1. [Summary](#1-summary)
2. [The problem](#2-the-problem)
3. [The need](#3-the-need)
4. [The solution](#4-the-solution)
5. [Users and roles](#5-users-and-roles)
6. [Product surfaces and scope](#6-product-surfaces-and-scope)
7. [Feature specification](#7-feature-specification)
8. [Rules engine: every check, with thresholds](#8-rules-engine-every-check-with-thresholds)
9. [Edge cases](#9-edge-cases)
10. [Architecture](#10-architecture)
11. [Technology stack](#11-technology-stack)
12. [External APIs and data sources](#12-external-apis-and-data-sources)
13. [Data model](#13-data-model)
14. [Integrity, signatures and trust](#14-integrity-signatures-and-trust)
15. [Offline storage and synchronisation](#15-offline-storage-and-synchronisation)
16. [Security](#16-security)
17. [Privacy and data protection](#17-privacy-and-data-protection)
18. [Reliability engineering](#18-reliability-engineering)
19. [Testing and quality assurance](#19-testing-and-quality-assurance)
20. [Performance budgets](#20-performance-budgets)
21. [Languages, literacy and accessibility](#21-languages-literacy-and-accessibility)
22. [Public website](#22-public-website)
23. [Deployment and operations](#23-deployment-and-operations)
24. [Sustainability, pricing and governance](#24-sustainability-pricing-and-governance)
25. [Roadmap](#25-roadmap)
26. [Risks and mitigations](#26-risks-and-mitigations)
27. [Open questions](#27-open-questions)
28. [What exists today (v1.0.1)](#28-what-exists-today-v101)
29. [Sources](#29-sources)

---

## 1. Summary

**Plot Passport** gives every smallholder farm plot a record that the farmer holds. The record shows:

- where the plot's edges are;
- which neighbours agreed or disagreed with each side;
- who witnessed the agreement;
- who may use the data, for what and until when;
- a signed history that cannot be changed without the change showing.

The same record turns into the plot file that EU buyers must file for cocoa, coffee, rubber, soy, palm oil, cattle and wood from 30 December 2026, and it passes the EU system's checks on the first try.

The product works with no internet, on cheap Android phones, in many languages. A farmer pays nothing. Cooperatives, exporters and programmes pay for shared registers, sync, bulk checks and direct filing to the EU system.

**Plot Passport is not a land title.** It is dated, witnessed, tamper-evident evidence that can support a title process, a dispute or a buyer's due diligence.

---

## 2. The problem

### 2.1 Most farmers cannot prove the edges of their land

- More than **1.1 billion people** are land-insecure. Only about **35%** of the world's land is formally documented. In Sub-Saharan Africa about **73%** of land is held under customary rules, and about **1%** of it is formally recognised (FAO, ILC and CIRAD global report, February 2026).
- Without proof, a farmer is exposed to boundary disputes, inheritance disputes and land grabs. It is also harder to borrow, invest in trees, or join a certification scheme.

### 2.2 A new law now needs exactly this data, at huge scale

- The EU Deforestation Regulation (EUDR), Regulation (EU) 2023/1115 as amended by Regulation (EU) 2025/2650, applies from **30 December 2026** to large and medium operators, to downstream operators and traders of all sizes, and to micro and small enterprises for products already covered by the old timber regulation. Natural persons and micro-enterprises follow for the other products on **30 June 2027** (European Commission, Access2Markets, 28 January 2026). That page's introduction says "micro and small enterprises" for the later date while its table lists only micro-enterprises; read Article 38 of the amended regulation before advising a small enterprise **[verify]**.
- Operators must give the **geolocation of every plot** that produced the goods and show it was not deforested after **31 December 2020**.
- Only the operator who first places a product on the market files the due diligence statement. Downstream operators and traders keep its reference number. All operators keep supplier and customer records for **five years** (same source).
- Micro and small primary operators in low-risk countries file a single **simplified declaration** instead (same source).
- Country benchmarking adopted on 22 May 2025 lists 4 high-risk countries, about 50 standard-risk countries (including Brazil, Indonesia and Malaysia) and 140 low-risk countries, with minimum annual check rates of 9%, 3% and 1% (Implementing Regulation (EU) 2025/1093, as summarised by Linklaters). The classification of Côte d'Ivoire, Ghana, Uganda and other producing countries must be read from the regulation itself **[verify]**.

### 2.3 The way plots are mapped today fails farmers and buyers

- Uganda had mapped about 1.65 million of its roughly 4 million coffee farms (Nile Post, 9 December 2026).
- Field reviews (European Forest Institute, December 2025, and others) report:
  - the same plot mapped several times by different buyers, while other plots are never mapped;
  - a village centre or office recorded instead of the farm;
  - degree-minute-second and swapped-coordinate mistakes;
  - phone GPS accuracy of about 3 to 5 m in the open and 10 to 15 m under canopy;
  - weak consent and data protection for farmers.
- The map usually belongs to the buyer. The farmer gets no copy, cannot reuse it with the next buyer, and cannot show it in a dispute.
- Files are rejected by the EU system for avoidable reasons: areas typed as text are read as 0, rings are not closed, boundaries cross themselves, polygons have holes, points over 4 ha are refused, and too many decimals create invalid shapes after rounding (EU Information System GeoJSON description and validation rules, read November 2026).

### 2.4 Existing tools do not close the gap

| Tool type | Examples | Gap |
|---|---|---|
| Buyer and certifier traceability platforms | Many commercial platforms | Data belongs to the buyer; paid; one supply chain each |
| Certification tools | Fairtrade Plot Insights | Free only for certified cooperatives |
| Community tenure tools | FAO Open Tenure (needs a SOLA server, last major upgrade 2021), Cadasta, STDM (current status of the last two **[verify]**) | Server-dependent or not built for the EU file |
| Field data collection | ODK, KoboToolbox, QField, TerraTrac, Ground, INATrace | Collect shapes; no neighbour sign-off, no signed record held by the farmer |
| File validators | plotline, georoots, eudr-geojson and similar | Desk tools; no field capture, no history |
| Deforestation risk | FAO Whisp, Global Forest Watch | Complementary; they analyse plots, they do not record them |

---

## 3. The need

### 3.1 Jobs to be done

| Who | Job | What "done" looks like |
|---|---|---|
| Farmer | Prove where my plot is and that my neighbours agree | A printed and digital record with neighbours' confirmation, that I keep and can show anyone |
| Farmer | Not be mapped again by every buyer | I share my passport; the buyer checks it in seconds |
| Farmer | Control who uses my data | I see and withdraw consent |
| Field agent | Map 20 to 40 plots a day without signal | Capture, check and fix on the spot; nothing lost |
| Cooperative | Deliver a clean plot list to each buyer before the deadline | One register, no duplicates or overlaps, exported or filed without rejections |
| Exporter or importer | File due diligence statements that pass | Validated GeoJSON or direct filing, with traceable evidence for five years |
| Auditor or authority | Check that a plot record is genuine | Offline verification of history and signature |
| NGO or land programme | Start community boundary work cheaply | Neighbour-confirmed records that feed formal processes |

### 3.2 Constraints that shape the product

1. **No signal for days.** Every core action must work offline.
2. **Cheap phones.** Android Go class devices with 1 to 2 GB RAM, small screens, old WebView. iPhones are rare among farmers but common among buyers.
3. **Expensive data.** Downloads must be small; maps must be fetched once and reused.
4. **Low literacy in the official language.** Icons, numbers, voice and local languages matter.
5. **Many hands.** A plot may be touched by the farmer, an agent, a cooperative and several buyers. Records must merge without a central authority deciding.
6. **Legal weight is fragile.** Any claim of legal effect must be careful and honest.
7. **Power imbalance.** A buyer or official could pressure a farmer to consent or to accept a boundary. The design must make coercion visible and reversible where possible.

### 3.3 Requirements in one line each

- R1: Capture plot boundaries accurately enough for the EUDR and for community use.
- R2: Record neighbours, witnesses and consent with each record.
- R3: Make every change visible and attributable; detect any tampering offline.
- R4: Produce EU files that pass on the first submission.
- R5: Find duplicates, overlaps and fake points across a register.
- R6: Work offline end to end; sync when possible; never lose data.
- R7: Let the farmer hold and share the record without an account.
- R8: Keep personal data minimal, consented, and erasable where law requires.
- R9: Be free for farmers; sustainable through organisations.
- R10: Be open: open source code, open file format, no lock-in.

---

## 4. The solution

### 4.1 Principles

1. **Farmer first.** The record belongs to the farmer. Organisations hold copies with consent.
2. **Local first.** Data lives on the device; servers are optional mirrors.
3. **Evidence, not authority.** The app records who said what and when. It never decides who owns land.
4. **Verifiable by anyone, offline.** Hashes and signatures, open format, open verifier.
5. **Fix before filing.** Catch every EU rejection reason in the field, while the farmer is still there.
6. **Honest limits.** State what the data proves and what it does not.

### 4.2 What the product is

- A **field app** (offline web app, later also an Android app) to capture, check, fix, witness, sign and share plot records.
- A **web console** for cooperatives and exporters to manage registers, resolve conflicts, export and file.
- A **verification service and page** anyone can use to check a passport.
- A **public website** explaining the product, the format and the limits.
- **Developer tools**: the open file format, a JavaScript library, a command line and an HTTP API.

### 4.3 What it is not

- Not a land registry, cadastre or title.
- Not a deforestation risk engine (it integrates FAO Whisp and similar tools).
- Not a payments, traceability-of-lots or mass-balance system (it exports to them).
- Not a surveillance tool for individuals; plot data is used only with recorded consent.

---

## 5. Users and roles

| Role | Typical device | Permissions |
|---|---|---|
| Farmer (producer) | Own phone or none | Owns plot records; grants and withdraws consent; can hold passports on paper |
| Field agent (recorder) | Android phone | Creates and edits records for farmers who agreed; records neighbours and witnesses; signs with own key |
| Witness | None or own phone | Confirms in person; optionally co-signs from own phone |
| Cooperative admin | Laptop and phone | Manages the organisation's register and agents; exports; resolves conflicts |
| Buyer or exporter | Laptop | Receives shared plots with consent; bulk checks; files to the EU system |
| Verifier | Any | Checks passports; no account needed |
| Programme admin (NGO, government pilot) | Laptop | Aggregated, consented statistics; key registry for its agents |
| Platform operator | Server | Runs hosted services; never sees encrypted personal data |

Access is per organisation and per plot. A person can hold several roles.

---

## 6. Product surfaces and scope

| Surface | Phase | Description |
|---|---|---|
| Field app (offline web app) | Built (v1.0.1), hardened in Phase 1 | Single HTML file or installed app |
| Android app | Phase 2 | Same code wrapped with Capacitor for better GPS, storage, background sync, Bluetooth GNSS receivers |
| Web console | Phase 2 | Multi-user registers, roles, review queues, bulk work |
| Sync service | Phase 2 | Optional encrypted mirror and exchange between devices and organisations |
| Verification page | Phase 1 | Static page; checks passports in the browser |
| Verification API | Phase 2 | Same checks over HTTP for buyers' systems |
| EU filing connector | Phase 3 | Files due diligence statements and simplified declarations through the EU Information System web services |
| Risk screening connector | Phase 2 | Sends plots to Whisp (and optionally Global Forest Watch) and stores results as events |
| Public website | Phase 1 | Product, format, limits, downloads, documentation |
| Library and command line | Built (v1.0.1) | Node package, later published |

**Out of scope for all phases:** deciding ownership; lot-level traceability; payments; land valuation.

---

## 7. Feature specification

Priority: **P0** must exist before any public release; **P1** needed for cooperatives at scale; **P2** later. "Built" means present in v1.0.1.

### 7.1 Plot capture

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| CAP-1 | Walk the boundary with GPS | P0 | Built | Records fixes continuously; pauses and resumes; shows live area and accuracy; rejects fixes worse than the chosen accuracy; thins the track; closes the ring; stores the accuracy range with the geometry |
| CAP-2 | Stand at each corner | P0 | Built | Averages at least 6 fixes per corner using inverse-variance weighting; undo last corner; minimum 3 corners |
| CAP-3 | One averaged point with declared area | P0 | Built | Refuses areas over 4 ha (except cattle) and under 0.0001 ha |
| CAP-4 | Type or paste coordinates | P0 | Built | Accepts decimal, decimal comma, degrees-minutes-seconds, GeoJSON, WKT; latitude first for typed pairs, with a visible "looks swapped" warning |
| CAP-5 | Draw or adjust on a map | P1 | Not built | Move, add and delete corners over an offline basemap or imagery; every edit is a geometry event with method "manual" |
| CAP-6 | External GNSS receiver | P2 | Not built | Bluetooth receivers (NMEA) through the Android app for sub-metre work |
| CAP-7 | Photos of corner markers | P1 | Not built | Photo per corner, compressed under 150 KB, hash stored in the event, file stored separately |
| CAP-8 | Capture quality gate | P0 | Partly built | Warn above 15 m accuracy; block "walk" finish with fewer than 3 distinct corners; warn when walking speed suggests a vehicle |
| CAP-9 | Simulated GPS for training | P0 | Partly built | Simulation exists and is labelled on screen. To add: store the method as simulated and refuse such plots in the EU file |

### 7.2 Import

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| IMP-1 | GeoJSON, KML, GPX, CSV, WKT | P0 | Built | Reads ODK and KoboToolbox geoshape strings, lat/lon columns, WKT and GeoJSON columns, any delimiter |
| IMP-2 | Plot Passport files and registers | P0 | Built | Merges by history (see 15) |
| IMP-3 | Shapefile (zipped) and GeoPackage | P1 | Not built | Reprojects to WGS 84 from any EPSG code in the file |
| IMP-4 | fiboa (field boundaries) GeoJSON and GeoParquet | P2 | Not built | Maps fiboa core fields to plot fields |
| IMP-5 | Column mapping wizard | P1 | Not built | User maps columns once; mapping saved per organisation |
| IMP-6 | Large files | P1 | Partly built | 60 MB in the browser; streaming parser for larger files in the console; progress and cancel |

### 7.3 Checks and repairs

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| CHK-1 | Per-plot checks | P0 | Built | All rules in section 8, each with a plain-language message, level, code and suggested fix |
| CHK-2 | Cross-plot checks | P0 | Built | Overlaps, duplicates, shared points (section 8.3) |
| CHK-3 | Safe automatic repairs | P0 | Built | Close, round, dedupe, rewind, single geometry, area as number, country code case |
| CHK-4 | Reviewed repairs | P0 | Built | Swap coordinates, flip sign, remove spikes, close a walked line, drop holes, simplify; one at a time; each recorded as a "repair" geometry event with the old geometry kept in history |
| CHK-5 | Self-intersection repair | P1 | Not built | Offer to split a bow tie into two valid polygons or to re-order corners by angle around the centroid, with a before and after map |
| CHK-6 | Validation against the live EU rules | P1 | Not built | Rules versioned (`rulesVersion`); a nightly job compares the rules page and the acceptance environment's responses with the local engine and alerts on differences |
| CHK-7 | Overlap with protected areas | P2 | Not built | Optional layer check, informative only |

### 7.4 Evidence: neighbours, witnesses, consent

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| EVD-1 | Neighbours per side | P0 | Built | Name, side, status (agreed, disputed, not asked), note; latest statement per neighbour wins; history kept |
| EVD-2 | Witnesses | P0 | Built | Name, role (chief, elder, official, other) |
| EVD-3 | Consent | P0 | Built | Who may use the data, purpose, until when; withdrawable |
| EVD-4 | Neighbour co-signature on their own phone | P1 | Not built | Neighbour scans a QR code of the boundary event, sees the map, confirms; their phone signs the event hash with their key and returns a QR code; works with no network |
| EVD-5 | Paper sign-off | P0 | Built (certificate with 6 signature lines) | Printed certificate carries the history code and a QR code of the passport hash (QR to add in P0) |
| EVD-6 | Photo of the signed paper | P1 | Not built | Stored as an attachment with its hash in the chain |
| EVD-7 | Thumbprint capture | P2 | Not built | Photo of the thumbprint on paper, not biometric matching |
| EVD-8 | Disputes | P0 | Built (flag) | A dispute shows on the plot, in lists and on the certificate; EU export still possible but flagged; console queue for resolution (P1) |
| EVD-9 | Evidence score | P0 | Built | Six items (boundary, accuracy, neighbours, witness, consent, signed); explained, never presented as a legal grade |

### 7.5 Signing, passports and verification

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| SIG-1 | Device signing key | P0 | Built | ECDSA P-256 created on the device; private key never exported by the app; key code shown |
| SIG-2 | Non-extractable key storage | P0 | Partly built | Store the CryptoKey object in IndexedDB with `extractable: false` (v1.0.1 stores the key in local storage; must change before release) |
| SIG-3 | Passport export | P0 | Built | JSON file with events, head, summary and signature |
| SIG-4 | Offline verification | P0 | Built | Chain, head, summary and signature checks; clear result in plain words |
| SIG-5 | QR passport | P1 | Not built | Compact passport summary and hash in a QR code; full file shared separately |
| SIG-6 | Key directory | P1 | Not built | Organisations publish their agents' public keys and key codes; verification shows "key belongs to X according to Y's directory" |
| SIG-7 | Key rotation and revocation | P1 | Not built | Signed rotation statement; revocation list per organisation; verifier warns for revoked keys and shows the revocation date |
| SIG-8 | Trusted timestamp | P2 | Not built | Optional RFC 3161 timestamp or OpenTimestamps proof of the head hash, so a date can be proven later |
| SIG-9 | Multi-signature passport | P1 | Not built | Farmer, agent and cooperative signatures on the same head |

### 7.6 Exports and filing

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| EXP-1 | EU GeoJSON | P0 | Built | Only plots with no errors; names optional; split by country and crop; Type I (one producer) or Type II (several) layout |
| EXP-2 | File size control | P0 | Partly built | Built: size shown against the 25 MB limit and download blocked above it. To add: split automatically into several files, each statement under 25 MB in total |
| EXP-3 | Producer limits | P1 | Not built | Warn when a statement would exceed 1,000 producers per commodity or 10,000 per statement |
| EXP-4 | Spreadsheet, backup, passport, certificate | P0 | Built | CSV with plot ID, name, producer, country, crop, area, method, accuracy, evidence, problems |
| EXP-5 | File to the EU Information System | P2 | Not built | SOAP web services V4: due diligence statement and simplified declaration; acceptance environment first; credentials held by the operator, never by the platform operator in plain text |
| EXP-6 | Store filing receipts | P2 | Not built | Reference and verification numbers stored as events on each plot included |
| EXP-7 | Five-year retention | P1 | Not built | Organisation registers keep filed versions for at least five years; export of the full evidence pack per statement |

### 7.7 Risk screening (integration, not judgement)

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| RSK-1 | Link to Whisp | P0 | Built | Export file opens in the Whisp app |
| RSK-2 | Whisp API job | P1 | Not built | Sends up to 500 plots synchronously or 10,000 asynchronously; respects 30 requests per minute; stores each plot's result columns and Whisp version as a "risk" event |
| RSK-3 | Global Forest Watch alerts | P2 | Not built | Optional query of integrated alerts after 2020 per plot |
| RSK-4 | Display | P1 | Not built | Shows results as "Whisp says" with date and version, never as Plot Passport's own verdict |

### 7.8 Registers, organisations and sync

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| ORG-1 | Local register | P0 | Built | All plots on one device |
| ORG-2 | Merge registers without a server | P0 | Built | Add, update, ignore, keep conflicting copy, refuse invalid |
| ORG-3 | Organisation accounts | P1 | Not built | Organisation, members, roles, agents' keys |
| ORG-4 | Encrypted sync | P1 | Not built | See section 15 |
| ORG-5 | Share with a buyer | P1 | Not built | Farmer-approved share of selected plots, with purpose and end date; buyer sees only shared fields |
| ORG-6 | Conflict review queue | P1 | Not built | Side by side histories and maps; choose, merge or keep both; decision recorded as an event |
| ORG-7 | Duplicate resolution across organisations | P2 | Not built | Two organisations discover they mapped the same plot (by geometry, not by names) without revealing personal data; uses hashed spatial cells |

### 7.9 Maps

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| MAP-1 | Vector outline map | P0 | Built | Plot, nearby plots, problem marks; no tiles needed |
| MAP-2 | Offline basemap | P1 | Not built | Region packs from a self-hosted PMTiles extract (roads, rivers, villages); downloaded once on Wi-Fi |
| MAP-3 | Imagery | P1 | Not built | Licensed satellite imagery as a background for drawing and checking; source and date shown |
| MAP-4 | 2020 forest layer | P2 | Not built | JRC global forest cover 2020 (V4) as an informative layer |

### 7.10 Interface and experience

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| UX-1 | English interface | P0 | Built | |
| UX-2 | French, Portuguese, Spanish, Bahasa Indonesia, Swahili | P0 for French, P1 others | Not built | All strings external; numbers and dates per locale |
| UX-3 | Local languages and voice prompts | P2 | Not built | Recorded audio for key steps (Twi, Baoulé, Luganda and others by programme) |
| UX-4 | Guided first plot | P1 | Not built | Under 5 minutes for a first-time agent |
| UX-5 | Accessibility | P0 | Partly built | WCAG 2.2 AA (section 21) |
| UX-6 | Print certificate | P0 | Built | A4 and Letter; "not a land title" visible; QR code to add |

### 7.11 Administration and reporting

| ID | Feature | Priority | State | Acceptance criteria |
|---|---|---|---|---|
| ADM-1 | Organisation dashboard | P1 | Not built | Plots by state, problems by type, disputes, consent expiring, EU readiness |
| ADM-2 | Agent quality report | P1 | Not built | Accuracy, rejected fixes, repairs needed, duplicates per agent |
| ADM-3 | Audit log | P1 | Not built | Every server-side action logged and signed by the server key |
| ADM-4 | Data export of everything | P0 | Built locally | Full backup; in the console, organisation-wide export in the open format |

---

## 8. Rules engine: every check, with thresholds

The rules engine is shared by the field app, the console, the API and the command line. Every rule has a stable **code**, a **level** (error blocks the EU export; warning needs a look; info is advice), a plain message, and an optional **fix**. The engine carries a `rulesVersion`; each check result stored on a plot records the version used.

### 8.1 EU Information System rules (source: EU GeoJSON description and validation rules, read November 2026)

| Rule | Source wording, in short | Code | Level | Fix |
|---|---|---|---|---|
| WGS 84 (EPSG:4326), longitude first, decimal degrees | Coordinate system | `out-of-range`, `outside-country` | error, warning | swap, flip sign |
| Latitude -90 to 90, longitude -180 to 180 | Coordinate ranges | `out-of-range` | error | swap when the swapped pair is valid |
| 6 decimals stored; extra decimals truncated and can create invalid shapes | Precision | `precision` | info | round |
| Corners identical after 6 decimals are duplicates | Duplicates | `duplicate-points` | error | dedupe |
| Point, MultiPoint, Polygon, MultiPolygon only; LineString and MultiLineString refused | Geometry types | `geometry-type`, `line-geometry` | error | close line into polygon (reviewed) |
| Polygon: at least 4 positions, first equals last | Closed rings | `open-ring`, `too-few-points` | error | close |
| No holes | Holes | `holes` | error | drop holes, or split in two halves (P1) |
| No crossing lines or overlapping sides | Self-intersection | `self-intersection`, `degenerate` | error | re-capture; P1 assisted repair |
| `Area` is a number in hectares; text such as `"3"` is read as 0 | Properties | `area-type` | error | convert to number |
| Point with no `Area` counts as 4 ha | Default area | `point-no-area` | info | |
| Point area above 4 ha refused except cattle | Area threshold | `point-over-4ha` | error | capture a polygon |
| Area at least 0.0001 ha | Minimum area | `area-too-small` | error | check unit |
| Property names are case-sensitive: `ProducerName`, `ProducerCountry`, `ProductionPlace`, `Area` | Properties | `property-case` | info | rename |
| `ProducerCountry` is an ISO 3166-1 alpha-2 code; required per feature when a file has several producers (Type II) | Producer country | `no-country`, `bad-country`, `country-case` | error or warning | uppercase |
| 25 MB total geolocation per statement | Size | file report | blocks download | split (P0 to add) |
| Up to 1,000 producers per commodity and 10,000 per statement | Producer limits | `producer-limit` | warning | split statements (P1 to add) |

The EU page has ambiguities that the engine resolves conservatively: the Point example shows nested brackets while the text describes one pair (the engine writes a single pair, which is valid RFC 7946), and `Area` is described for points while examples put it on polygons (the engine writes `Area` on points only, where the 4 ha default would otherwise apply; whether adding it to polygons changes anything in the EU system is **[verify]**).

### 8.2 Field quality rules (Plot Passport's own)

| Code | Level | Threshold | Why |
|---|---|---|---|
| `null-island` | error | any position exactly 0, 0 | GPS had no fix |
| `tiny` | warning | polygon under 0.01 ha (100 m²) | Wrong corners or units |
| `huge` | warning | polygon over 5,000 ha | Several plots in one, or a wrong corner |
| `gps-spike` | warning | a corner whose two edges are both longer than max(25 m, 1.5 × median edge), meeting at under 20 degrees, with the base under half the shorter edge | GPS jump while walking |
| `dense` | info | over 1,000 corners | File size; simplify with Douglas-Peucker |
| `orientation` | info | clockwise outer ring | RFC 7946 prefers counter-clockwise; fixed on export |
| `outside-country` | warning | centroid outside the producer country's bounding box (62 producing countries) | Swapped or wrong-sign coordinates; P1: use real borders, not boxes |
| `low-accuracy` | warning | any corner recorded worse than 15 m | Re-measure in the open |
| `no-name`, `no-country`, `commodity` | warning or error | missing values | Needed for filing and for people |
| `could-be-point` | info | polygon at or under 4 ha when the user prefers points | A polygon is better evidence; never forced |
| `boundary-disputed` | warning | latest statement of any neighbour is "disputed" | Shown everywhere, including the certificate |

### 8.3 Cross-plot rules

| Code | Level | Test | Note |
|---|---|---|---|
| `shared-point` | warning | two or more plots with the same point after rounding to 6 decimals | Typical village-centre or office point |
| `duplicate-plot` | warning | overlap covers over 90% of the smaller plot and the two areas differ by under 20% | Same plot mapped twice |
| `overlap` | warning | overlap over max(20 m², 2% of the smaller plot) | Boundary error or dispute; small overlaps within GPS error are ignored |
| `overlap-limit` | info | more than 20,000 candidate pairs | P1: spatial index (R-tree or S2 cells) removes this limit |

Overlap area is measured today by grid sampling. **P1:** replace with exact polygon clipping (for example the `polygon-clipping` library or GEOS through WebAssembly) and add property-based tests comparing both.

### 8.4 Rule maintenance

1. Rules live in one module with a table of codes, levels, thresholds and message keys (translations).
2. Any change bumps `rulesVersion` and needs a test case for the new behaviour.
3. A monthly check compares the EU documentation pages (GeoJSON description, validation rules, change log) with the stored copy and opens an issue on any change.
4. Before each release, a set of golden files (valid and invalid) is submitted to the **EU acceptance environment** through its echo and validation services and the outcomes are compared with the engine's (P2, needs an operator account).

---

## 9. Edge cases

### 9.1 Geometry

- Plot crossing the antimeridian or a pole: refuse with a clear message (no commodity plots there in practice).
- Plot straddling a national border: allowed; `outside-country` warns; producer country is the farmer's declaration.
- MultiPolygon where parts are far apart (over 5 km): warn; often two plots recorded as one.
- Polygon with two corners only, or all corners on one line: `degenerate`.
- Spikes caused by the agent returning to the start: treat a short closing loop as a spike candidate.
- Re-walk of an existing plot: new geometry event; old geometry kept; area change over 20% shown as a warning.
- Coordinates in UTM or another projection in an import: detect by value ranges and ask for the EPSG code; never guess silently.
- Coordinates as integers (for example 6123456): detect missing decimal point.
- Mixed decimal comma and decimal point in one CSV: per-cell parsing; CSV delimiter guessed from the header.
- GPS jumping indoors before the walk starts: discard fixes before the first fix under the accuracy target.
- Holes that are real (a neighbour's house inside the farm): split into two polygons on export; keep the hole in the record.

### 9.2 People and evidence

- Farmer with the same name as another: the plot ID, not the name, identifies a plot.
- Farmer without a phone: the agent holds the record; the farmer gets the printed certificate with QR code and history code; a later phone can import the passport.
- Plot owned by a family or group: producer can be a group; members listed as optional names (P1).
- Tenant or sharecropper: role field (owner by custom, tenant, sharecropper, user by permission); evidence never states ownership (P1).
- Neighbour is a forest, river, road or public land: side recorded as "natural boundary" with a description instead of a person (P1).
- Neighbour disagrees later: a new statement; dispute flag returns; history keeps both.
- Consent withdrawn after sharing: new consent event; future shares stop; buyers' copies are informed through sync when online (P1). Already filed EU statements cannot be recalled; this is stated before consent is given.
- Agent leaves the organisation: key revoked from that date; past signatures stay valid as "signed before revocation" (P1).
- Coercion: consent and confirmation screens use the farmer's language and voice prompts; the certificate states "Not a land title"; disputes can never be hidden by an organisation.

### 9.3 Devices and data

- Phone storage full: warn at 90% of the estimated quota; refuse new captures before writing half a record.
- Browser data cleared or evicted: request persistent storage (not yet done in v1.0.1); remind to back up after every 10 new records; sync (P1) is the real fix.
- Device clock wrong: event times are trusted only as "device time"; sync records server receipt time; trusted timestamps (P2) for proof.
- Two agents edit the same plot offline: both histories kept; conflict queue (section 15).
- App update while offline with pending records: data format migrations are forward-only and tested on real stored data; the old service worker serves until the new one is ready.
- Very large cooperative (100,000 plots): console and server only; the phone holds the agent's own region.
- Lost phone: if the signing key was on it, revoke the key; if records were not backed up or synced, they are lost (the reason sync matters).

### 9.4 Filing

- Plot valid today but rules change: `rulesVersion` stored; re-check on export.
- A statement over 25 MB: split by region or producer group.
- Same plot supplied to several buyers: each buyer files its own statement; the plot ID stays the same; the farmer sees each share.
- Plot with a deforestation flag from Whisp: Plot Passport still exports (it is not the judge) but shows the result and its source.

---

## 10. Architecture

### 10.1 Overview

```
 Farmer / agent phone                       Optional services (hosted or self-hosted)
 ┌──────────────────────────────┐           ┌───────────────────────────────────────────┐
 │ Field app (PWA or Android)   │  HTTPS    │ Sync API (stateless, horizontally scaled) │
 │  - UI                        │◄────────► │  - auth, organisations, roles             │
 │  - rules engine (geo)        │  when     │  - encrypted event store                  │
 │  - record engine (passport)  │  online   │  - share grants                           │
 │  - IndexedDB event store     │           │ Postgres + PostGIS                        │
 │  - signing key (WebCrypto)   │           │ Object storage (photos, files, backups)   │
 │  - offline map packs         │           │ Job workers: Whisp, GFW, EU filing        │
 └──────────────────────────────┘           │ Public key directory and revocations     │
                                            └───────────────────────────────────────────┘
 Web console (same engines, multi-user)     Public website + verification page (static)
 CLI and library (same engines, Node)       Verification API (stateless, same engines)
```

### 10.2 Design decisions

| Decision | Choice | Reason | Alternative rejected |
|---|---|---|---|
| Source of truth | Append-only signed events on the device | Works offline; tamper-evident; merges without a server | Server database as truth (breaks offline, puts the farmer last) |
| One engine everywhere | Same JavaScript modules in app, console, API, CLI | One set of rules, one set of tests | Separate server validator (drift between results) |
| Server role | Mirror, exchange, jobs; never required for core use | Resilience and farmer ownership | Server-centric SaaS |
| Personal data | Kept out of the hash chain from format v2 (salted references) | Erasure without breaking history (section 17) | Names inside events (v1 format; to migrate) |
| Maps | Self-hosted vector tiles and licensed imagery | OSM's public tiles forbid offline use | tile.openstreetmap.org (policy forbids bulk and offline) |
| Client platform | Web first, then Capacitor Android | One code base; installable from a link; Android adds reliable GPS and storage | Native-only (two code bases, store gatekeeping) |

---

## 11. Technology stack

| Layer | Choice | Version policy | Notes and alternatives |
|---|---|---|---|
| Language | TypeScript (migrating the v1 JavaScript modules) | Strict mode | Types for events and rules reduce whole classes of bugs |
| UI | Preact or Svelte, no heavy framework | Pin minor versions | v1 uses plain DOM; keep the bundle under budget (section 20) |
| Build | Vite | Pin | Produces the PWA, the single-file build and the console |
| Local storage | IndexedDB through `idb` (small wrapper) | Pin | One object store per register, events keyed by plot and sequence; schema migrations versioned |
| Service worker | Workbox or a small hand-written worker | Pin | Precache app shell; cache map packs; versioned caches |
| Crypto | WebCrypto: SHA-256, ECDSA P-256; optional Ed25519 where supported | Browser built-in | Pure-JS SHA-256 fallback already exists for old WebViews; signing needs WebCrypto (HTTPS) |
| Geometry | Own engine (v1) plus `polygon-clipping` for exact overlaps; optional GEOS via WebAssembly in the console | Pin | Turf.js is an alternative for helpers |
| Maps | MapLibre GL JS with PMTiles | Pin | Leaflet is lighter but weaker for vector tiles |
| Android | Capacitor with native GPS, filesystem and background sync plugins | Pin | React Native rejected (second code base) |
| Server | Node.js LTS with Fastify | LTS only | Go is an alternative if load demands; same rules engine requires JS or WebAssembly |
| Database | PostgreSQL 16+ with PostGIS | Managed or self-hosted | Spatial index for cross-organisation duplicate checks |
| Queue | Postgres-based (pg-boss) | Pin | Avoids another moving part; Redis only if needed |
| Object storage | S3-compatible (any provider) | | Photos, backups, evidence packs |
| Auth | Passkeys (WebAuthn) plus email or SMS one-time codes for organisation users | | Farmers need no account |
| EU filing | SOAP client (for example `soap` for Node, or generated from the WSDL) | Follow the EU API version (V4 now) | WS-Security UsernameToken with password digest |
| Tests | Node test runner, fast-check (property tests), Playwright (real browsers), jsdom (fast UI tests) | | Section 19 |
| CI/CD | GitHub Actions | | Signed releases, reproducible builds |
| Monitoring | Sentry-compatible error reporting (opt-in on devices), Prometheus and Grafana or a hosted equivalent for servers | | No personal data in logs |

---

## 12. External APIs and data sources

| Service | What it provides | Access | Limits and terms (with date read) | Use in Plot Passport | Alternatives |
|---|---|---|---|---|---|
| **EU Information System (EUDR), TRACES** | Filing of due diligence statements (DDS) and simplified declarations (SD); echo service for tests | SOAP web services. Production `eudr.webcloud.ec.europa.eu/tracesnt/`, acceptance `acceptance.eudr.webcloud.ec.europa.eu/tracesnt/`. WS-Security UsernameToken with PasswordDigest and timestamp; `WebServiceClientId` header; `OperatorAccessIdentifier` when acting for several operators | Current API V4 (V3 in transition; V1 and V2 decommissioned). V4 removed statement detail retrieval over the API. 25 MB geolocation per statement; up to 200 commodities, 1,000 producers per commodity and 10,000 per statement; references to up to 2,000 other statements. Credentials: EU Login account, validated operator user, Authentication Key from the profile. No cost or rate limit stated (read November 2026) | Phase 3 connector; credentials stay with the operator (encrypted, never visible to platform staff) | Operators upload the exported GeoJSON by hand in the web interface (works today) |
| **FAO Whisp** (app and API) | Deforestation and land-use risk indicators per plot (`risk_pcrop`, `risk_acrop`, `risk_timber`, `risk_cattle` coming) with values low, high or more_info_needed | Web app at whisp.openforis.org (no Earth Engine account needed); API documented at /api/docs; Python package `openforis-whisp` (MIT, needs a Google Earth Engine project) | API config (read 12 Dec 2026): 10 MB request body; 500 geometries synchronous, 10,000 asynchronous; 60 s and 1,800 s timeouts; 30 requests per 60 s; 2 concurrent analyses; max plot 100,000 ha. Package version 3.0.0a25 is a pre-release. API authentication and terms at openforis.org/whisp-terms **[verify]** | Phase 2 risk job; results stored as events labelled with Whisp version and date | Global Forest Watch; own Earth Engine scripts; commercial providers |
| **Global Forest Watch Data API** (WRI) | Tree cover loss, integrated deforestation alerts (`gfw_integrated_alerts`) and many datasets, queried with SQL over a geometry | `data-api.globalforestwatch.org`; account, token, then API key in `x-api-key`; keys expire after one year | Rate limits not published; lowest tier without allowed domains; more quota by contacting WRI. Cost not stated (read 12 Dec 2026) **[verify]** | Phase 2 optional alerts after 2020 | Whisp; Earth Engine |
| **JRC Global Forest Cover 2020** | 10 m map of forest cover at 31 Dec 2020 | Google Earth Engine `JRC/GFC2020/V4` (V2 deprecated); also JRC downloads | Free use with attribution. JRC states it is non-mandatory, non-exclusive and not legally binding for EUDR (read 12 Dec 2026) | Informative map layer (P2); never a verdict | Whisp uses it among other layers |
| **Google Earth Engine** | Server-side analysis of satellite layers | Cloud project; noncommercial and commercial terms differ **[verify]** | Quotas per project | Only if running own analysis | Whisp API avoids needing it |
| **Basemap: Protomaps PMTiles** (from OpenStreetMap) | Vector basemap, extractable by region | Download builds, host on own storage | Full planet about 120 GB at zoom 0 to 15; daily builds; ODbL with OpenStreetMap attribution; do not hotlink (read 12 Dec 2026) | Phase 1 offline region packs, zoom capped to keep packs small | MapTiler, Mapbox (paid, offline terms vary) |
| **OpenStreetMap public tiles** | Raster tiles | tile.openstreetmap.org | Offline use and bulk prefetch **not permitted**; unique User-Agent; visible attribution; no SLA (read 12 Dec 2026) | **Not used** for offline packs | Protomaps, own tile server |
| **Satellite imagery** | Background for drawing and checking | EOX Sentinel-2 cloudless: commercial use only with an EOX commercial licence; sub-licensing not allowed by default; offline caching not addressed (read 12 Dec 2026). Esri World Imagery, Mapbox Satellite, Bing: terms **[verify]** | | Phase 1: online imagery with clear licence; Phase 2: licensed offline packs | Sentinel-2 raw data from Copernicus (free, needs processing) |
| **Country boundaries** | Accurate borders for `outside-country` | geoBoundaries (CC BY 4.0) or Natural Earth (public domain) **[verify licences]** | Simplified per country to keep size small | Replace bounding boxes (P1) | |
| **ISO 3166-1** | Country codes | Built-in table (249 codes) | Update when ISO changes | Producer country | |
| **SMS providers** | One-time codes, neighbour confirmation by SMS (optional) | Africa's Talking, Twilio, Infobip, local aggregators | Uganda example (Jan 2025, approximate): Twilio about US$0.26 per SMS, Plivo about US$0.11; sender ID registration takes about three weeks and may cost UGX 100,000 to 500,000 locally. Prices change; check per country **[verify]** | Console logins (P1); never required for farmers | WhatsApp share links (no API cost); USSD (P2) |
| **AgStack Asset Registry (GeoID)** | Unique field identifiers from geometry | Account required; API details not public on the page read | Format and licence not stated (read 12 Dec 2026) **[verify]** | Optional cross-reference ID (P2) | Plot Passport's own IDs plus hashed S2 cells |
| **fiboa** | Open field boundary schema, GeoJSON and GeoParquet | Apache-2.0, version 0.3.0 work in progress | | Import and export (P2) | |
| **Trusted timestamps** | Proof that a hash existed at a time | RFC 3161 authorities (some free), OpenTimestamps (Bitcoin anchored) | Availability varies **[verify]** | P2 optional | |

**Rule for every integration:** the result is stored as an event naming the service, its version, the request date and a hash of the response, and the app shows "Service X says", never its own verdict.

---

## 13. Data model

### 13.1 Entities

| Entity | Key fields | Notes |
|---|---|---|
| Plot | `id` (PP-CC-XXXX-XXXX), `events[]` | State is derived from events |
| Event | `plot`, `seq`, `ts`, `type`, `by`, `data`, `prev`, `hash`, `sig?` | Append-only |
| Derived plot state | name, producer {name, country, role}, commodity, place, geometry, method, accuracy range, declared area, computed area, neighbours[], witnesses[], consents[], notes[], risk[], filings[], head, count | Computed; never edited directly |
| Person reference (v2) | `ref` = salted hash, `display` held separately | Personal data store (section 17) |
| Identity (key) | keyId, public key, name, organisation, created, revoked? | Private key never leaves the device |
| Organisation | id, name, country, members, roles, key directory, settings | Server side |
| Share grant | plot ids, grantee, purpose, fields, until, created by consent event | Server side mirror of consent events |
| Filing | statement reference and verification numbers, plots, date, operator, status | Event on each plot plus server record |
| Attachment | hash, type, size, storage location, encryption key reference | Photo, signed paper |
| Register | format, version, exportedAt, plots[] | Exchange format |

### 13.2 Event types

| Type | `data` | Rules |
|---|---|---|
| `plot.create` | name, producer, commodity, place | Must be seq 1 |
| `geometry` | geometry, method (walk, corners, point, import, manual, repair, simulated), accuracy {min, max}, source | Old geometry kept in history |
| `update` | changed details | |
| `neighbour` | person ref, side, status, note | Latest per neighbour wins |
| `witness` | person ref, role | |
| `consent` | grantee, purpose, until, withdrawn? | Latest per grantee wins |
| `note` | text | |
| `cosign` (P1) | event hash confirmed, signer key, signature | From neighbour or witness devices |
| `risk` (P1) | service, version, date, results, response hash | |
| `filing` (P2) | statement numbers, operator, date | |
| `dispute.resolve` (P1) | decision, by, reference | Never deletes the dispute history |

### 13.3 Format versions

- **v1 (current):** names inside events; passport summary signed.
- **v2 (before public release):** personal data by reference; `rulesVersion` on checks; `cosign` events; QR summary. The v2 reader reads v1 files; a one-way migration converts v1 registers and re-signs them, keeping the v1 head in a `migrated-from` event so old passports still verify.

---

## 14. Integrity, signatures and trust

### 14.1 What is protected

| Threat | Protection |
|---|---|
| An entry is changed later | Each event hash covers its content and the previous hash; any change breaks the chain from that point |
| Entries removed from the end | The passport's signed `head` and `count` |
| A different summary added on top | The summary is recomputed from events and must match; it is also signed |
| A forged passport | Signature by a key whose code the verifier compares with the issuer (in person, by phone, or through a key directory) |
| Backdating | Device time is only a claim; server receipt time (sync) and trusted timestamps (P2) give independent dates |

### 14.2 What is not protected, said plainly

- A signature proves the file was not changed since the key signed it. It does not prove the facts are true, or who owns the key.
- An agent who records a false boundary and signs it produces a valid but false record. Defences are neighbours' co-signatures, witnesses, photos, cross-plot overlap checks and the dispute history.

### 14.3 Keys

- ECDSA P-256 keys generated with WebCrypto, stored as non-extractable keys in IndexedDB (to do; v1.0.1 stores an exported key).
- Key code: fingerprint of the public key shown as XXXX-XXXX-XXXX-XXXX.
- Rotation: the old key signs a statement naming the new key.
- Revocation: organisations publish a signed list with dates; verifiers show signatures made after revocation as invalid and earlier ones as "valid, key later revoked".
- Backup of keys: not offered for agents (a lost key is replaced, not restored); organisation keys kept in a hardware security module or a cloud key service.

### 14.4 Canonical form

Canonical JSON (sorted keys, no spaces, UTF-8) is part of the format specification, with test vectors published so other implementations can check themselves.

---

## 15. Offline storage and synchronisation

### 15.1 On the device

- IndexedDB, one store for events, one for derived state (rebuildable), one for attachments.
- Request persistent storage with `navigator.storage.persist()` on first record (to do). Chrome and Safari grant or refuse it silently based on use; Firefox asks. Persistent data is evicted only by the user; best-effort data can be evicted under storage pressure, all of the origin at once (MDN, read December 2026).
- Safari can delete script-written data of a site with no user interaction for seven days of browser use when tracking prevention is on. Whether this applies to apps saved to the home screen is not stated on the page read **[verify]**. iPhone users are therefore told to sync or back up.
- Every write is a transaction: event appended and derived state updated together, or neither.
- Integrity check on start: verify the chain of every plot changed since the last check; quarantine broken plots and keep the bytes for recovery.

### 15.2 Sync protocol (P1)

1. The client sends, per plot, its `head` and `count`.
2. The server answers which plots it lacks or has longer histories for.
3. Events travel in batches; each batch is idempotent (same events, same result).
4. Merge rule per plot:
   - same history: nothing;
   - one history extends the other: keep the longer;
   - histories split: keep both; the incoming copy becomes a conflict copy and goes to the review queue;
   - invalid chain: refuse and report.
5. Event payloads holding personal data are encrypted with the organisation's data key before leaving the device; the server stores ciphertext plus the minimum metadata needed (plot id, seq, hash, geometry cell for duplicate checks).
6. Retries with exponential backoff; resumable uploads for attachments; works on 2G.
7. The server never rewrites events. Resolution is a new event signed by the person who decided.

### 15.3 Sharing between organisations

A consent event names the grantee, purpose and end date. The server delivers only the granted plots and fields to the grantee. Withdrawal stops future delivery and is pushed to the grantee, who must stop using the data under its own legal duties.

---

## 16. Security

### 16.1 Threat model

| # | Threat | Actor | Impact | Controls |
|---|---|---|---|---|
| T1 | False boundary recorded to take land | Powerful neighbour, corrupt agent | Farmer loses land | Neighbour sides and co-signatures; disputes never hidden; overlap checks; certificate says "not a land title"; history shows every change and who made it |
| T2 | Coerced consent or confirmation | Buyer, official | Data used against the farmer | Consent in own language with voice; withdrawal always possible; consent events show who recorded them; organisations audited by programme admins |
| T3 | Forged passport | Fraudster | Fake supply-chain claims | Signatures; key directory; verifier explains what is and is not proven |
| T4 | Stolen or lost phone | Thief | Data exposure; key misuse | Device lock required by the Android app; app PIN option; key revocation; personal data encrypted at rest in the Android app (P1) |
| T5 | Server breach | Attacker | Mass personal data leak | Personal payloads end-to-end encrypted with organisation keys; server holds ciphertext; least privilege; backups encrypted; no personal data in logs |
| T6 | Malicious import file | Attacker | Script injection, crash | Parsers never evaluate content; all text escaped before display; size and depth limits; fuzzing (section 19) |
| T7 | Supply-chain attack on dependencies | Attacker | Code injection | Few dependencies; lockfiles; pinned versions; Dependabot or Renovate review; SRI for any external script (none planned); reproducible builds |
| T8 | Fake app or fake verification page | Phisher | False "valid" results | Signed Android releases; published app hashes; verification page on one documented domain; offline verifier in every app |
| T9 | EU filing credentials stolen | Attacker | Fraudulent statements | Credentials encrypted with a key service; used only by the filing worker; per-operator isolation; audit log |
| T10 | Replay or reordering in sync | Attacker | Corrupt registers | Hash chains; idempotent batches; server rejects broken chains |
| T11 | Re-identification from shared plots | Buyer, researcher | Privacy harm | Names optional in exports; aggregates only above a minimum count; geometry shared only under consent |

### 16.2 Application security requirements

- Content Security Policy with no inline scripts in hosted builds (the single-file offline build is the documented exception, distributed with a published hash).
- HTTPS only; HSTS on hosted domains.
- Output encoding everywhere (already done in v1 with one escape function; to keep under review).
- Server: OWASP ASVS level 2 as the target; rate limiting on auth and verification API; input size limits; structured logging without personal data.
- Secrets in a managed secret store; rotation every 90 days for service credentials.
- Security review before the first public release and yearly after; responsible disclosure policy and `security.txt` on the website.

---

## 17. Privacy and data protection

### 17.1 Personal data held

Producer name, neighbour and witness names, optional phone numbers, photos, plot geometry (a location linked to a person), consent records.

### 17.2 Laws to respect

| Law | When it applies | Key duties |
|---|---|---|
| EU GDPR | When an EU operator or the platform processes data of identifiable farmers, or the service targets the EU | Lawful basis, information, minimisation, security, rights, transfers |
| National laws in producing countries | Processing in or about people in that country. Examples: Côte d'Ivoire Law 2013-450, Ghana Data Protection Act 2012 (Act 843), Uganda Data Protection and Privacy Act 2019, Kenya Data Protection Act 2019, Benin Digital Code (Law 2017-20), Brazil LGPD, Indonesia Personal Data Protection Law 2022 **[verify each, including registration duties with national authorities]** | Often registration with a data protection authority, consent, local storage rules |
| EUDR record keeping | Operators | Keep due diligence records for five years |

Plot Passport, as software run on a farmer's or organisation's device, does not itself process data on a server. Once the hosted sync service exists, the platform operator becomes a processor for organisations, and needs data processing agreements, a register of processing, and a data protection impact assessment before launch.

### 17.3 Design rules

1. **Minimise.** Names are optional for the EU file; phone numbers are never required.
2. **Separate.** From format v2, events refer to people by salted hash; names live in a separate encrypted store. Deleting the name and its salt erases the person while the chain stays valid (crypto-shredding).
3. **Consent is an event.** Purpose, grantee and end date are recorded and visible to the farmer.
4. **Explain limits before consent.** Data already filed with the EU cannot be pulled back; this is said before consent is given.
5. **No tracking.** No analytics on devices by default; opt-in crash reports without personal data.
6. **Export everything.** Farmers and organisations can take all their data in the open format at any time.

---

## 18. Reliability engineering

"Very reliable" is defined by these targets and the means to meet them.

### 18.1 Targets

| Area | Target |
|---|---|
| Data loss on device | Zero events lost after the app confirms a save, across crashes, battery loss and updates |
| Integrity | 100% of stored plots pass chain verification on start; any failure is quarantined and reported, never silently repaired |
| EU file acceptance | 100% of plots exported as "ready" pass the EU system's geometry validation (measured on the acceptance environment and on operator feedback) |
| Rule accuracy | Zero false "ready" results on the golden test set; false warnings under 2% on field data |
| Area accuracy | Within 0.5% of a reference GIS calculation (geodesic) for plots from 0.01 to 1,000 ha |
| Offline | Every P0 feature works in airplane mode |
| Sync service availability | 99.5% monthly (not needed for core use) |
| Recovery | Server recovery point 15 minutes, recovery time 4 hours; device recovery from the last backup or sync |
| Verification determinism | The same passport gives the same result in every implementation and version |

### 18.2 Means

1. **Append-only events with hashes**: corruption is detectable, not hidden.
2. **Transactions** for every write; derived state rebuildable from events.
3. **Forward-only, tested migrations** for stored data, run against copies of real anonymised registers before release.
4. **Backups**: local file backup reminders; automatic encrypted sync (P1); server point-in-time recovery; quarterly restore drills.
5. **Defensive parsing**: every import path fuzzed; malformed input gives a message, never a crash.
6. **Versioned rules** with golden files from the EU documentation and from field data.
7. **Feature flags and staged rollout** for hosted services; Android releases staged at 5%, 20%, 100%.
8. **Observability**: server metrics, traces and alerts; opt-in device error reports.
9. **Field pilots** before each major release (section 25).
10. **Kill switch** for any integration (Whisp, GFW, EU filing) without affecting core use.

---

## 19. Testing and quality assurance

| Layer | Tools | What | Gate |
|---|---|---|---|
| Unit | Node test runner | Geometry, parsing, rules, hashing, signing, merging (42 tests today) | 100% pass; coverage of rules module at least 95% of branches |
| Property-based | fast-check | Area invariance under rotation and ring start; rewind idempotent; round then check never creates new errors; merge commutative and idempotent; parse(write(x)) equals x | Required for engine changes |
| Golden files | Repository fixtures | Each EU rule: one valid and one invalid file; field samples with known problems (13 today) | Exact expected codes |
| Cross-implementation | Python or Go verifier from the published spec | Passports and test vectors verify identically | Before format releases |
| UI fast tests | jsdom | Click-through of every screen (28 steps today) | Every commit |
| Real browsers | Playwright on Chromium, Firefox, WebKit; Android emulator with low RAM | Offline mode, storage, service worker update, printing | Every release |
| Real devices | Device lab or cloud farm: Android Go 1 GB, mid-range Android, older iPhone | GPS capture, performance, storage eviction | Every release |
| GPS field trials | Known reference plots measured with a survey-grade receiver | Area and position error by capture method, open sky and canopy | Before Phase 1 release, then yearly |
| Fuzzing | Jazzer.js or fast-check generators | All importers and the passport reader | Nightly |
| Security | Dependency audit, static analysis, external pentest | Section 16 | Before public launch |
| Accessibility | axe-core, manual screen reader checks | WCAG 2.2 AA | Every release |
| Load | k6 | Sync and verification API at 10 times expected peak | Before Phase 2 launch |
| EU acceptance environment | Echo and submission tests with an operator account | Filing connector | Before Phase 3 launch |
| Usability | Sessions with agents and farmers in at least two countries | Task success, time per plot, errors | Before each phase |

Definition of done for any feature: acceptance criteria met, tests at the right layers, translated strings, accessibility checked, documentation updated, changelog entry.

---

## 20. Performance budgets

| Item | Budget |
|---|---|
| App download (installed PWA, first load) | Under 300 KB compressed without maps (v1 single file is about 200 KB uncompressed) |
| Start on a 1 GB Android Go phone | Under 2 s to an interactive list of 1,000 plots |
| Check 1,000 plots with cross-plot checks | Under 5 s on a mid-range phone; under 1 s in the console |
| Capture | GPS fix handling under 16 ms per fix; battery under 8% per hour of walking |
| Offline map pack | Under 30 MB per district at the chosen zoom range |
| Passport file | Under 50 KB for a typical plot without photos |
| Sync | Works on 2G at 50 kbit/s; a day's work (40 plots) syncs in under 2 minutes |

---

## 21. Languages, literacy and accessibility

- All text in translation files; plural rules and number formats per locale.
- Launch languages: English, French; then Portuguese, Spanish, Bahasa Indonesia, Swahili; local languages with partners.
- Low literacy: icons on every main action, numbers shown large, audio prompts for capture and consent, confirmations read aloud.
- Accessibility: WCAG 2.2 AA; touch targets at least 44 px; contrast at least 4.5:1; works with TalkBack and VoiceOver; no information by colour alone (problem levels also use symbols and words).
- Units: hectares by default, with local units (acres, carrés, etc.) shown alongside where partners confirm the conversion **[verify each local unit]**.

---

## 22. Public website

| Page | Content |
|---|---|
| Home | Problem, solution, who it is for, "not a land title", start buttons (try the demo, install, for organisations) |
| How it works | Capture, check, witness, sign, share; short videos |
| For farmers | Plain language, local languages, what the farmer controls |
| For cooperatives and exporters | EU readiness, registers, filing, pricing |
| Verify a passport | Offline-capable verification page; drop a file or scan a QR code |
| EU file checker | Paste or drop GeoJSON, KML, CSV; see problems and download a fixed file; runs in the browser, nothing uploaded |
| Format specification | Open format, test vectors, change log |
| Developers | Library, command line, API reference |
| Research | The sources in `docs/research.md` |
| Privacy, terms, security | Plain policies; `security.txt`; responsible disclosure |
| Status | Service status for hosted parts |

Website requirements: static site (Astro or plain HTML), no third-party trackers, under 100 KB per page without media, all tools run client-side, available in at least English and French at launch.

---

## 23. Deployment and operations

| Component | Hosting | Notes |
|---|---|---|
| Website, verification page, PWA | Static hosting with a CDN (GitHub Pages, Cloudflare Pages or similar) | Immutable versioned assets; service worker update flow tested |
| Single-file app | Release asset with published SHA-256 | Can be shared by USB, Bluetooth or WhatsApp |
| Android app | Google Play and direct APK download | Signed; staged rollout; APK hash published |
| Sync API, console, workers | Container platform in two regions; EU region for EU customers | Infrastructure as code (Terraform or Pulumi) |
| Database | Managed PostgreSQL with PostGIS, point-in-time recovery | Encrypted at rest |
| Object storage | S3-compatible, versioned buckets | Lifecycle rules for backups |
| Map packs | Object storage and CDN | Rebuilt monthly from Protomaps builds |
| CI/CD | GitHub Actions | Tests, builds, signed artefacts, deploy previews |
| Monitoring | Errors, metrics, uptime, alerting on call | Runbooks for each alert |

Release process: semantic versions; changelog; release candidates tested on devices; staged rollout; rollback plan for every release.

---

## 24. Sustainability, pricing and governance

### 24.1 Principles

- Free forever for farmers and for single-device use, including EU file export.
- Organisations pay for what costs money to run: hosting, sync, bulk jobs, filing, support.
- The format, engine and field app stay open source (MIT), so nobody is locked in.

### 24.2 Proposed tiers (to test with pilots; no market prices were verified)

| Tier | For | Includes |
|---|---|---|
| Free | Farmers, agents, small groups | Field app, offline everything, exports, verification |
| Cooperative | Farmer organisations | Shared register, sync, roles, console, conflict queue, Whisp jobs |
| Exporter | Exporters and importers | Several suppliers' registers, bulk checks, evidence packs, EU filing connector, support agreement |
| Programme | NGOs, governments, development partners | Deployment support, local languages, training, aggregated reporting, self-hosting help |

Other funding: grants from land-rights and deforestation programmes; paid integration work; training.

### 24.3 Governance

- Public repository, public roadmap, contribution guide, code of conduct.
- The format specification is versioned separately, with test vectors, so others can build compatible tools.
- An advisory group of farmer organisations and land-rights practitioners reviews changes that affect farmers' rights (consent, disputes, sharing).

---

## 25. Roadmap

Dates align with the EUDR: 30 December 2026 for large and medium operators, and 30 June 2027 for micro-enterprises and natural persons.

| Phase | Window | Goals | Exit criteria |
|---|---|---|---|
| 0. Done | December 2026 | v1.0.1: offline app, rules engine, signed passports, merge, CLI, docs, private demo | 42 unit and CLI tests, 28 browser steps pass |
| 1. Harden and pilot | January to March 2027 | Non-extractable keys; persistent storage; format v2 (personal data by reference); QR on certificate; real country borders; exact overlap clipping; file splitting; French; public website with file checker and verifier; GPS field trials; pilot with 2 cooperatives in 2 countries | 1,000 plots recorded in pilots; zero data loss; all exported files accepted; usability goals met |
| 2. Organisations | April to June 2027 | Android app; sync service; console; share grants; conflict queue; Whisp jobs; key directory and revocation; co-signature by neighbours; Portuguese, Spanish, Bahasa Indonesia, Swahili | 20,000 plots across at least 5 organisations; sync 99.5% available; security review passed |
| 3. Filing and scale | July to December 2027 | EU filing connector (V4); evidence packs; five-year retention; map and imagery packs; offline basemap drawing; trusted timestamps; fiboa import and export | First statements filed through the connector; 100,000 plots |
| 4. Land programmes | 2028 | Integration with formal land processes where partners exist; dispute resolution workflows; local language audio | Agreements with at least one land programme |

### 25.1 Success measures

- Plots recorded with at least one neighbour confirmation.
- Share of exported plots accepted by the EU system on first submission.
- Duplicate and overlap problems found and resolved before filing.
- Number of farmers holding their own passport (paper or digital).
- Disputes recorded and later resolved (as reported by partners).
- Cost per plot recorded, compared with current mapping campaigns.

---

## 26. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| EU rules or API change again | High | Medium | Versioned rules; monthly documentation diff; connector isolated |
| Records used to legitimise a land grab | Medium | High | Neighbours and disputes always visible; "not a land title"; advisory group; partner vetting for programmes |
| Data loss on phones | Medium | High | Persistent storage, backups, sync, integrity checks |
| Agents record carelessly or falsely | Medium | Medium | Quality reports per agent; cross-plot checks; co-signatures |
| Low adoption by farmers | Medium | High | Free; paper certificate; local languages; value shown through buyers (no re-mapping) |
| Buyers prefer their own platforms | High | Medium | Open format and exports into their tools; position as the farmer's copy, not a competitor |
| Map and imagery licensing costs | Medium | Medium | Self-hosted OSM vector tiles; imagery as an optional paid layer |
| Legal exposure from privacy laws | Medium | High | Minimisation, separation, DPIA, local counsel per launch country |
| Funding | Medium | High | Paid organisation tiers; grants; low hosting costs by design |
| Single maintainer | High at start | High | Open source, documentation, test suite, recruit contributors early |

---

## 27. Open questions

1. Which countries and commodities for the first pilots, and which partner organisations?
2. Who operates the hosted service, and in which legal entity and jurisdiction?
3. Format v2: confirm the personal data separation design with a privacy lawyer.
4. Whether the EU system treats an `Area` property on polygons in any way (section 8.1).
5. Exact authentication and terms of the Whisp API for third-party apps.
6. Global Forest Watch quotas and terms for a commercial integration.
7. Imagery provider and licence for offline use.
8. National data protection registration duties in each pilot country.
9. Whether land administrations in pilot countries would accept Plot Passport records as supporting evidence, and in what form.
10. Brand name check and trademark search for "Plot Passport" before public launch.

---

## 28. What exists today (v1.0.1)

| Part | State |
|---|---|
| Rules engine (`src/geo.js`) | All rules in 8.1 to 8.3 except producer limits; safe and reviewed repairs; readers for GeoJSON, KML, GPX, CSV, WKT; EU export |
| Record engine (`src/passport.js`) | Hash chain, derived state, evidence score, ECDSA signing and offline verification, register merge |
| Field app (`src/app.js`, `src/index.html`) | All screens in English; capture by walk, corners, point, typed coordinates; import, check, fix, export, certificate, verification, settings |
| Builds (`dist/`) | Installable offline app, single-file app, demo with 13 sample plots |
| Command line (`bin/plot-passport.js`) | check, fix, verify |
| Tests | 42 unit and command-line tests; 28 end-to-end browser steps in jsdom |
| Documentation | README, research notes, file format, changelog, licence (MIT), this specification |
| Not yet | Everything marked "Not built" or "Partly built" in section 7; checks on real phones; public release |

Known gaps to close before any public release: non-extractable key storage (SIG-2), persistent storage request, simulated captures marked and blocked from export (CAP-9), file splitting (EXP-2), QR code on the certificate (EVD-5), personal data separation (format v2), real-device testing.

---

## 29. Sources

Read between November and December 2026. Figures change; check before reuse.

**Land rights**
- FAO, ILC and CIRAD global land tenure report, February 2026: [FAO newsroom](https://www.fao.org/newsroom/detail/global-report-highlights-slow-progress-in-expanding-secure-land-tenure/en), [CIRAD](https://www.cirad.fr/en/press-area/press-releases/2026/global-report-shows-slow-progress-on-secure-land-tenure), [UN News](https://news.un.org/en/story/2026/02/1167037)

**EUDR law and dates**
- [Regulation (EU) 2025/2650 on EUR-Lex](https://eur-lex.europa.eu/eli/reg/2025/2650/oj/eng)
- [European Commission, Access2Markets: delay until December 2026 and other developments](https://trade.ec.europa.eu/access-to-markets/en/news/delay-until-december-2026-and-other-developments-implementation-eudr-regulation)
- [Implementing Regulation (EU) 2025/1093 (country benchmarking)](https://eur-lex.europa.eu/eli/reg_impl/2025/1093/oj) and [Linklaters summary](https://sustainablefutures.linklaters.com/post/102kcd4/eu-deforestation-regulation-country-risk-classification-adopted-by-the-commissio)
- [Implementing Regulation (EU) 2026/1565 (Information System rules)](https://eur-lex.europa.eu/eli/reg_impl/2026/1565/oj/eng/pdf)

**EU Information System**
- [Operator API documentation](https://eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/index.html)
- [Acquiring credentials](https://eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/acquiring-credentials.html)
- [GeoJSON file description](https://eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/geojson-description.html)
- [Validation rules](https://eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/validation-rules.html)

**Forest and risk data**
- [openforis-whisp on PyPI](https://pypi.org/project/openforis-whisp/), [Whisp app](https://whisp.openforis.org/), [Whisp API configuration](https://whisp.openforis.org/api/config)
- [Global Forest Watch Data API: getting started](https://developer-portal-prod-e9r.pages.dev/how-tos/getting-started-using-global-forest-watch-data-api)
- [JRC global forest cover 2020 in Earth Engine](https://developers.google.com/earth-engine/datasets/catalog/JRC_GFC2020_V2)

**Maps**
- [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
- [Protomaps basemap downloads](https://docs.protomaps.com/basemaps/downloads)
- [EOX Sentinel-2 cloudless licence](https://cloudless.eox.at/documentation/license)

**Field boundaries and identifiers**
- [fiboa specification](https://github.com/fiboa/specification)
- [AgStack Asset Registry](https://agstack.github.io/agstack-website/asset_registry)

**Devices and storage**
- [MDN: storage quotas and eviction criteria](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

**Messaging**
- [Uganda SMS pricing guide (sent.dm)](https://www.sent.dm/resources/uganda-sms-pricing)

**Field problems and context** (cited by publisher and date; see `docs/research.md`)
- Nile Post, 9 December 2026 (Uganda coffee mapping); European Forest Institute, December 2025; IISD, August 2026; WWF, December 2025; GSMA (Ethiopia export earnings).
