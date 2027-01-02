type IJsonResponse = ISuccessResponse | IErrorResponse;

interface ISuccessResponse {
	ok: true;
	[key: string]: any;
}

interface IErrorResponse {
	ok: false;
	error: string;
	_stack_: string | null;
}

export function jsonResponse(value: IJsonResponse, status = 200, headers: Record<string, string> = {}): Response {
	return new Response(`${JSON.stringify(value)}\n`, {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
	});
}

export function errorResponse(status: number, error: Error): Response {
	return jsonResponse({ ok: false, error: error.message, _stack_: error.stack ?? null }, status);
}

export function emptyResponse(status = 204): Response {
	return new Response(null, { status });
}
