import { z } from "zod";

// By default zod builds faster parsers with eval, which the security policy forbids.
z.config({ jitless: true });

export { z };
