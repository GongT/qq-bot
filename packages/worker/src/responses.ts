export function jsonResponse(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
	return new Response(JSON.stringify(value), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
	});
}

export function errorResponse(status: number, message: string): Response {
	return jsonResponse({ ok: false, error: message }, status);
}

export function emptyResponse(status = 204): Response {
	return new Response(null, { status });
}
