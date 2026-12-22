type OwnerRead = {error: {code?: string} | null; data: unknown};

export async function studioOwnerStatus<Client>(
  requireMember: () => Promise<Client>,
  readOwnerOnly: (client: Client) => PromiseLike<OwnerRead>,
): Promise<200 | 401 | 403 | 503> {
  let client: Client;
  try {
    client = await requireMember();
  } catch {
    return 401;
  }
  try {
    const {error, data} = await readOwnerOnly(client);
    if (error) return error.code === '42501' ? 403 : 503;
    return data && typeof data === 'object' && 'modules' in data && Array.isArray(data.modules) ? 200 : 503;
  } catch {
    return 503;
  }
}
