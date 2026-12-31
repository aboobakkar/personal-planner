import { getAuth } from "@/lib/auth";
import { handleAuthRequest } from "@/lib/better-auth";

const handle = async (request: Request) => handleAuthRequest(await getAuth(), request);

export { handle as GET, handle as POST };
