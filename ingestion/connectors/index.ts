import type { Connector } from "./types";
import { cdcNwss } from "./cdc-nwss";
import { canada } from "./canada";
import { esrNz } from "./esr-nz";
import { rivmNl } from "./rivm-nl";
import { sumeauFr } from "./sumeau-fr";
import { amelagDe } from "./amelag-de";

export const CONNECTORS: Connector[] = [cdcNwss, canada, esrNz, rivmNl, sumeauFr, amelagDe];

export const CONNECTOR_BY_ID: Record<string, Connector> = Object.fromEntries(
  CONNECTORS.map((c) => [c.id, c]),
);
