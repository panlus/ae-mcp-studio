export function okResult(data) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
}

export function errResult(err) {
  const payload = {
    ok: false,
    code: err?.code || "ERROR",
    message: err?.message || String(err),
    details: err?.details || undefined
  };
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ]
  };
}

export function wrapHandler(fn) {
  return async (args) => {
    try {
      const data = await fn(args || {});
      return okResult(data);
    } catch (err) {
      return errResult(err);
    }
  };
}
