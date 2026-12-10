import type { Connector } from "./types";
import { cdcNwss } from "./cdc-nwss";
import { canada } from "./canada";
import { esrNz } from "./esr-nz";
import { rivmNl } from "./rivm-nl";
import { sumeauFr } from "./sumeau-fr";
import { amelagDe } from "./amelag-de";
import { sciensanoBe } from "./sciensano-be";
import { bagCh } from "./bag-ch";
import { ssiDk } from "./ssi-dk";
import { sluSe } from "./slu-se";
import { cdpheCo } from "./cdphe-co";
import { phsScot } from "./phs-scot";

export const CONNECTORS: Connector[] = [cdcNwss, canada, esrNz, rivmNl, sumeauFr, amelagDe, sciensanoBe, bagCh, ssiDk, sluSe, cdpheCo, phsScot];

export const CONNECTOR_BY_ID: Record<string, Connector> = Object.fromEntries(
  CONNECTORS.map((c) => [c.id, c]),
);
