import { recordProofView } from "@/lib/share/proof";
import { pingHandler } from "@/lib/share/ping";

export const POST = pingHandler(recordProofView);
