import { describe, it, expect } from "vitest";
import * as route from "./route";

// Guards against the wrong code ending up in this file: Inngest needs all three
// methods here, and reviews need the long time limit.
describe("/api/inngest route", () => {
    it("exports the GET, POST and PUT handlers Inngest calls", () => {
        expect(typeof route.GET).toBe("function");
        expect(typeof route.POST).toBe("function");
        expect(typeof route.PUT).toBe("function");
    });

    it("allows reviews to run for up to 5 minutes", () => {
        expect(route.maxDuration).toBe(300);
    });
});
