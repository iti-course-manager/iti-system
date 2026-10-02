import { describe, expect, it } from "vitest";
import { ambassadorEmailFor } from "@/lib/ambassadorEmails";

describe("ambassadorEmailFor", () => {
  it("derives dotted lowercase gmail addresses", () => {
    expect(ambassadorEmailFor("Yasmine Shalabi")).toBe("yasmine.shalabi@gmail.com");
    expect(ambassadorEmailFor("Hana Abo Eissa")).toBe("hana.abo.eissa@gmail.com");
  });

  it("matches the verified import-batch mappings", () => {
    expect(ambassadorEmailFor("Rana Wael Mohamed Khodary El-Seddawy")).toBe(
      "rana.wael.mohamed.khodary.elseddawy@gmail.com",
    );
    expect(ambassadorEmailFor("Nour Mohamed Galal Abd Hamed Ali Abu Raya")).toBe(
      "nour.mohamed.galal.abd.hamed.ali.abu.raya@gmail.com",
    );
    expect(ambassadorEmailFor("Mahmoud Ahmed Mahmoud Mahmoud Omar")).toBe(
      "mahmoud.ahmed.mahmoud.mahmoud.omar@gmail.com",
    );
  });

  it("collapses whitespace and strips non-letters", () => {
    expect(ambassadorEmailFor("  Omar   Sherif  Eltabarany ")).toBe(
      "omar.sherif.eltabarany@gmail.com",
    );
    expect(ambassadorEmailFor("Rana Wael Mohamed Khodary El-Seddawy")).not.toContain("-");
  });
});
