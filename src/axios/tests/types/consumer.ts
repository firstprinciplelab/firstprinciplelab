import Axios, { Http, createHttpClient, FakeTransport, type HttpResponse } from '@rawnodejs/axios';
const legacy = new Axios();
legacy.GET('http://localhost');
const fake = new FakeTransport().fake('*', { status: 200, body: { ok: true } });
const client = createHttpClient({ profile: 'compat', transport: fake } as never);
const response: Promise<HttpResponse<{ ok: boolean }>> = client.get('http://example.test');
Http.acceptJson().timeout(1000).get<{ ok: boolean }>('https://example.com');
void response;
