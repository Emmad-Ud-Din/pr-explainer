import { Inngest } from "inngest";

// One Inngest client for the whole app; "id" names our app in the Inngest dashboard
export const inngest = new Inngest({ id: "pr-explainer" });
