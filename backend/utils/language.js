export const normalizeLanguage = (lang) => (lang === 'hi' ? 'hi' : 'en');

export const getLanguageInstruction = (lang, { jsonValuesOnly = false } = {}) => {
  const safeLang = normalizeLanguage(lang);
  if (safeLang === 'hi') {
    return jsonValuesOnly
      ? "CRITICAL INSTRUCTION: The requested language is 'hi'. You MUST translate your final JSON output values strictly into pure Hindi (Devanagari script), NEVER use Hinglish. DO NOT use ANY asterisks (*) or markdown formatting in your response."
      : "CRITICAL INSTRUCTION: The requested language is 'hi'. You MUST reply strictly in pure Hindi (Devanagari script), NEVER use Hinglish. DO NOT use ANY asterisks (*) or markdown formatting.";
  }
  return jsonValuesOnly
    ? "CRITICAL INSTRUCTION: The requested language is 'en'. You MUST reply entirely in English. DO NOT use ANY asterisks (*) or markdown formatting in your response."
    : "CRITICAL INSTRUCTION: The requested language is 'en'. You MUST reply entirely in English. DO NOT use ANY asterisks (*) or markdown formatting.";
};
