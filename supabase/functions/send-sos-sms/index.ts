import { handleCorsPreflight, secureJsonResponse } from '../_shared/security.ts';

// Retired legacy endpoint. The passenger explicitly confirms sending in the
// phone's Messages app. Never accept a body user_id or dispatch background SMS.
Deno.serve((request: Request) => {
  if (request.method === 'OPTIONS') {
    return handleCorsPreflight(request, 'POST, OPTIONS');
  }
  return secureJsonResponse(
    request,
    { error: 'Use the eSAKAY Safety page to open Messages and confirm your emergency alert.' },
    410,
  );
});
