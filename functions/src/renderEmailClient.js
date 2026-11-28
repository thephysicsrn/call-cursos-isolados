/**
 * Sends payment confirmation email payload to the Render email microservice.
 */
export async function sendConfirmationViaRender({
  renderEmailUrl,
  renderEmailSecret,
  payload,
  fetchImpl = globalThis.fetch,
}) {
  if (!renderEmailUrl) {
    return { skipped: true, reason: 'RENDER_EMAIL_URL não configurada.' };
  }

  const headers = {
    'Content-Type': 'application/json',
  };
  if (renderEmailSecret) {
    headers.Authorization = `Bearer ${renderEmailSecret}`;
  }

  const response = await fetchImpl(renderEmailUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Render email service HTTP ${response.status}`);
  }
  return data;
}
