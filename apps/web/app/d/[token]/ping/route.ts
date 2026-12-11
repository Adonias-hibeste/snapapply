import { recordDealView } from "@/lib/deal/client";
import { pingHandler } from "@/lib/share/ping";

export const POST = pingHandler(recordDealView);
