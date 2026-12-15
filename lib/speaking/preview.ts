export function transcriptOnly() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_SPEAKING_PREVIEW === "1" &&
    !process.env.OPENAI_API_KEY?.trim()
  );
}
