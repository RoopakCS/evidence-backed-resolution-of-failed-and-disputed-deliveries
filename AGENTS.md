# UI implementation guidance

Before changing UI in `customerclient`, `driverclient`, or `adminclient`, read the repository-root [`DESIGN.md`](DESIGN.md). It is the canonical shared design system.

Use the shared tokens from [`design-system/tokens.css`](design-system/tokens.css) for colors, typography, radii, and global styles. Do not add a competing client-level design system or hard-code shared token values in components. Keep role-specific layout and workflow decisions within their client.

Keep the shadcn style on the Nova family: `radix-nova` for the Radix-based customer client and `base-nova` for the Base UI driver and admin clients. Do not change their underlying primitive bases as part of visual styling.

# Docket: product context

Docket is "Evidence-backed resolution of failed and disputed deliveries". The project is already underway. Treat the existing code as the source of truth for how things are built, and use this section to understand what we are building and why. Do not restructure existing work to match this text.

## The problems we are solving

1. **No proof of what happened.** When a delivery fails or is disputed, the customer says one thing, the driver remembers another, and the last scan shows neither. Support agents resolve cases without evidence in front of them.
2. **Customers must re-explain everything on every call.** Reaching customer care by phone means telling the story from the beginning each time, and sometimes the agent does not understand or does not get it. Customers want to ask once, in their own language, to something that already knows what happened.
3. **Delivery instructions are too limited.** Existing carrier apps let the customer give little more than an address. Customers need a free, open way to say how and where they want the parcel handled, without being boxed into fixed fields.
4. **Instructions are not followed, and nobody can tell.** Customers complain that drivers ignore their instructions. Without proof of following them, it is one person's word against another's.

## The idea

One shared **delivery case** per parcel. It holds the customer's instructions, every delivery attempt, the driver's proof, flagged exceptions and the customer's conversation. Customers, drivers and support agents all work from this same record, so disputes are settled on evidence instead of recollection.

## Three parts, one case

1. **Driver proof.** The driver sees the customer's instructions and records each attempt (delivered or failed) with a photo (and optional in-app audio note or signature), GPS point and time. When the customer gave instructions, the proof shows whether they were followed. Photos and audio are captured with the in-app camera and microphone only. Uploading from the gallery or files is not allowed. GPS and time are captured automatically and cannot be edited afterwards.
2. **Exception detection.** The system compares proof with instructions and tracking events. It flags mismatches (for example, the GPS point is far from the address, or the proof does not show the instruction was followed) and gaps (an instruction with no proof, a parcel with no scan for too long) and opens a ticket.
3. **Customer assistant.** The customer asks about their own parcel in plain language, in any language they prefer (Tamil and English are examples, not limits). The assistant already has the full case context, so the customer never re-explains. It answers only from real case data, shows which record it used, and hands the case to a human, with a summary, when it cannot answer or the customer asks.

Delivery happens where signal is poor, so the driver side must work offline and sync later without losing or duplicating anything.

## Users and what they do

- **Customer** (`customerclient`): track a parcel, see its status and how old that status is, give delivery instructions freely in their own words (plus a photo of the drop-off spot if they want), request a reschedule or return, view each attempt with its proof, raise a dispute, chat with the assistant, ask for a human.
- **Driver** (`driverclient`, React PWA, offline-capable): view the shipments assigned to them, read the customer's instructions as a checklist, record attempts with in-app camera, microphone, and signature evidence, keep working without network. Drivers do not accept or decline shipments or instructions.
- **Support agent** (`adminclient`): work the ticket list by status and severity, read the case summary, exceptions and evidence before the chat transcript, assign, resolve or escalate.
- **Administrator** (`adminclient`): assign drivers to shipments, verify drivers, manage users, tune exception thresholds.

## Workflow

1. The customer gives instructions for a parcel, in free form.
2. An administrator assigns a driver to the shipment. The driver sees it with the instructions.
3. The driver attempts delivery and records it with in-app camera photo, GPS and time, including proof that the instructions were followed.
4. A completed or failed attempt is announced to the rest of the system.
5. Exception rules run on the attempt. A match opens a ticket that names the rule and points to the evidence.
6. A support agent reviews the evidence, then resolves or escalates. The customer is notified of each status change.
7. At any point the customer can ask the assistant in their own language. It can open a ticket for a human with a summary of the conversation, so nobody has to repeat the story.

## Principles that must hold

- Evidence is append-only. A correction is a new record, never an edit.
- Evidence comes from the in-app camera, microphone, and device sensors only, never from uploaded files.
- The same action sent twice must produce one result.
- Nothing recorded on a device is lost until the server confirms it.
- A customer sees only their own cases. Every role sees only what it needs.
- The assistant never states a fact about a case that is not in the record, and says so when it has no data.
- Customers are never forced into fixed instruction formats or a single language.
- Each service owns its own data. Services share ids and events, not tables.
- Never commit or print secrets.

## Scope

Out of scope: route planning, billing, payments, and changes to the carrier's own systems. Carrier data comes from a mock back end and a tracking sandbox. Keep the carrier generic in code, UI, seed data and docs.

## Stack (from the repo)

.NET services (ASP.NET Core, EF Core) with MySQL, JWT auth shared through `Docket.Security`, event shapes in `Contracts`, Groq for the assistant, and React + TypeScript + Vite clients built as PWAs. Hosting target is AWS. Follow the conventions already in each project.

## Working style

Small, staged changes. No broad redesigns or folder moves without asking. If a requirement here conflicts with existing code, ask before changing either.