//! Text handling for imported documents: splitting pages into search chunks and
//! turning free text into a full-text query.

use crate::db::Passage;

/// Target chunk size in characters: a few paragraphs, enough to answer from.
const CHUNK: usize = 1100;

/// Splits each page into paragraph-aligned chunks. Pages too short to stand on
/// their own (headings, figure pages) are carried into the next chunk.
pub fn chunk_pages(pages: &[String]) -> Vec<Passage> {
    let mut out = Vec::new();
    let mut buf = String::new();
    let mut start = 1i64;
    for (i, page) in pages.iter().enumerate() {
        let n = i as i64 + 1;
        if buf.is_empty() {
            start = n;
        }
        for para in page.split("\n\n").map(str::trim).filter(|p| !p.is_empty()) {
            if !buf.is_empty() && buf.len() + para.len() > CHUNK {
                out.push(Passage { page_start: start, page_end: n, text: std::mem::take(&mut buf) });
                start = n;
            }
            if !buf.is_empty() {
                buf.push_str("\n\n");
            }
            buf.push_str(para);
            // A single huge paragraph (no blank lines on the page) is cut at sentence ends.
            while buf.len() > CHUNK * 2 {
                let cut = split_point(&buf, CHUNK);
                let rest = buf.split_off(cut);
                out.push(Passage { page_start: start, page_end: n, text: std::mem::replace(&mut buf, rest.trim_start().to_owned()) });
                start = n;
            }
        }
        if buf.len() >= CHUNK / 3 {
            out.push(Passage { page_start: start, page_end: n, text: std::mem::take(&mut buf) });
        }
    }
    if !buf.trim().is_empty() {
        out.push(Passage { page_start: start, page_end: pages.len() as i64, text: buf });
    }
    out
}

/// The last sentence end before `target`, or a char boundary at it.
fn split_point(s: &str, target: usize) -> usize {
    let mut cut = target.min(s.len());
    while !s.is_char_boundary(cut) {
        cut -= 1;
    }
    s[..cut].rfind(". ").map(|i| i + 2).filter(|&i| i > target / 2).unwrap_or(cut)
}

const STOP: &[&str] = &[
    // pt
    "que", "para", "com", "uma", "como", "mais", "por", "dos", "das", "nos", "nas", "não", "sim", "ser", "são", "foi", "tem",
    "sua", "seu", "isso", "esse", "essa", "este", "esta", "qual", "quais", "quando", "onde", "porque", "pelo", "pela", "entre",
    "também", "muito", "sobre", "ele", "ela", "eles", "elas", "você", "vou", "vai", "está", "estou", "então", "assim", "aqui",
    "quero", "entender", "aprender", "explica", "explicar", "agora", "ainda", "cada", "todo", "toda", "num", "numa", "aos",
    // en
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "what", "how", "why", "you", "your", "about", "into",
    "want", "learn", "understand", "explain", "can", "not", "but", "its", "has", "have",
];

/// Builds an FTS5 query that matches any meaningful word of `text`.
/// Every term is quoted, so user input can never be read as FTS syntax.
pub fn fts_query(text: &str) -> Option<String> {
    let mut seen = Vec::<String>::new();
    for w in text.split(|c: char| !c.is_alphanumeric()) {
        let w = w.to_lowercase();
        if w.chars().count() < 3 || STOP.contains(&w.as_str()) || seen.contains(&w) {
            continue;
        }
        seen.push(w);
        if seen.len() == 32 {
            break;
        }
    }
    (!seen.is_empty()).then(|| seen.iter().map(|w| format!("\"{w}\"")).collect::<Vec<_>>().join(" OR "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_quotes_terms_and_drops_noise() {
        assert_eq!(fts_query("Quero entender o Teorema de Pitágoras!").unwrap(), "\"teorema\" OR \"pitágoras\"");
        assert_eq!(fts_query("a e o"), None);
        assert_eq!(fts_query("x\" OR 1"), None);
    }

    #[test]
    fn chunks_respect_size_and_pages() {
        let para = "Uma frase qualquer sobre vetores. ".repeat(10);
        let page = vec![para.clone(); 6].join("\n\n");
        let pages = vec![page.clone(), "Capítulo 2".into(), page];
        let chunks = chunk_pages(&pages);
        assert!(chunks.iter().all(|c| c.text.len() <= CHUNK * 2));
        assert_eq!(chunks.first().unwrap().page_start, 1);
        assert_eq!(chunks.last().unwrap().page_end, 3);
        // The short heading page is merged forward rather than standing alone.
        assert!(chunks.iter().any(|c| c.text.starts_with("Capítulo 2") || c.text.contains("Capítulo 2")));
        let one_blob = vec!["Frase longa. ".repeat(400)];
        assert!(chunk_pages(&one_blob).iter().all(|c| c.text.len() <= CHUNK * 2));
    }
}
