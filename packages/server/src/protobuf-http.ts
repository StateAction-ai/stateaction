export const PROTOBUF_MEDIA_TYPE = "application/x-protobuf";

export function hasProtobufBody(request: Request): boolean {
  return (
    request.headers
      .get("content-type")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase() === PROTOBUF_MEDIA_TYPE
  );
}

export function acceptsProtobuf(request: Request): boolean {
  return (request.headers.get("accept") ?? "").split(",").some((range) => {
    const [mediaType, ...parameters] = range.trim().toLowerCase().split(";");
    if (mediaType?.trim() !== PROTOBUF_MEDIA_TYPE) return false;
    const quality = parameters.find((parameter) =>
      /^q\s*=/.test(parameter.trim()),
    );
    if (quality === undefined) return true;
    const value = Number(quality.split("=")[1]);
    return value > 0 && value <= 1;
  });
}
