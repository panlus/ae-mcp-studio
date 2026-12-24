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
      const result = okResult(data);
      // A completed operation may still report failed writes. Keep the original
      // result fields accessible at the top level for clients inspecting steps.
      if (data?.ok === false && (data.code === "TASK_CANCELLED" || data.code === "BATCH_FAILED" || data.code === "EFFECT_SET_FAILED" || data.code === "SCENE_WRITE_FAILED")) {
        result.isError = true;
      }
      return result;
    } catch (err) {
      return errResult(err);
    }
  };
}
