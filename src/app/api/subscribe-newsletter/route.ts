export async function POST(req: Request) {
  const formData = await req.formData();

  const res = await fetch(
    "https://go.formulaire.info/data_user/v5SWqXJ5/cc7VjqH2/preview/recorder.php",
    {
      method: "POST",
      body: formData,
    },
  );
  // Consume response body to avoid leaving an unread stream.
  await res.text();

  return new Response(null, { status: res.status });
}
