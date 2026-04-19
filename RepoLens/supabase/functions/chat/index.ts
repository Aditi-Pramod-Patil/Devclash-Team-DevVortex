import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const query = body?.query
    if (!query) throw new Error('Query is required')

    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) throw new Error('GEMINI_API_KEY is not configured')

    const systemPrompt = `You are RepoLens AI, a concise coding assistant that helps developers understand codebases.
Answer clearly and concisely. Use bullet points when listing multiple items.
Keep answers under 200 words unless details are specifically requested.
Mention specific file paths like \`src/auth/middleware.js\` when relevant.`

    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gemini-1.5-flash',
        max_tokens: 512,
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: query }
        ]
      })
    })

    // Read response as text first to avoid JSON parse errors
    const rawText = await response.text()
    let data: Record<string, unknown>

    try {
      data = JSON.parse(rawText)
    } catch {
      throw new Error(`Gemini returned non-JSON: ${rawText.slice(0, 100)}`)
    }

    if (!response.ok) {
      const errMsg = (data?.error as Record<string,string>)?.message || `Gemini error ${response.status}`
      throw new Error(errMsg)
    }

    const choices = data?.choices as Array<Record<string, unknown>>
    const textResult = (choices?.[0]?.message as Record<string,string>)?.content
      || "Sorry, I couldn't generate an answer."

    return new Response(JSON.stringify({ result: textResult }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
