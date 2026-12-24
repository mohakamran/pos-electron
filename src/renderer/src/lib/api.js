export class ApiError extends Error {
  constructor({ code, message, details }) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

/** Calls `window.pos` and turns the result envelope into a value or an ApiError. */
export async function api(channel, payload) {
  const [group, method] = channel.split('.');
  const result = await window.pos[group][method](payload);
  if (!result.ok) throw new ApiError(result.error);
  return result.data;
}
