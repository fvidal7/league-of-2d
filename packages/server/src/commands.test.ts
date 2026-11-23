import { describe, expect, it } from "vitest";
import { RTT } from "@moba/shared";
import { parseRtt } from "./commands";

describe("parseRtt", () => {
  it("devolve o t e arredonda o ping", () => {
    expect(parseRtt({ t: 1234.5, ping: 41.6 })).toEqual({ t: 1234.5, ping: 42 });
  });

  it("ping fora do formato vira 0 e fica entre 0 e o máximo", () => {
    expect(parseRtt({ t: 1 })).toEqual({ t: 1, ping: 0 });
    expect(parseRtt({ t: 1, ping: -5 })).toEqual({ t: 1, ping: 0 });
    expect(parseRtt({ t: 1, ping: 1e9 })).toEqual({ t: 1, ping: RTT.maxMs });
  });

  it("sem t a mensagem é descartada", () => {
    expect(parseRtt({ ping: 20 })).toBeNull();
    expect(parseRtt({ t: Number.NaN })).toBeNull();
    expect(parseRtt(null)).toBeNull();
  });
});
