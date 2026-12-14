import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { reviewPullRequest } from "@/inngest/review-pull-request";

// Reviews run here now, so this route gets the long time limit
export const maxDuration = 300;

// Inngest calls this address to find and run our functions
export const { GET, POST, PUT } = serve({
    client: inngest,
    functions: [reviewPullRequest],
});
