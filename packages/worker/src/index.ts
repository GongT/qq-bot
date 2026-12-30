import { env } from "cloudflare:workers";

console.log(env);
export default {
	fetch() {
		return new Response(`Running in ${navigator.userAgent}!`);
	},
};
