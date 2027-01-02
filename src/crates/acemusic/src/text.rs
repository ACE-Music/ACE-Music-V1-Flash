//! Titles and names as people write them: compared, shortened and measured the same way by the
//! service and the command line.
use unicode_casefold::UnicodeCaseFold;

/// Marks that take no place of their own: combining ones, and those that only steer the direction.
pub fn is_combining_or_format(c: char) -> bool {
    matches!(
        c,
        '\u{0300}'..='\u{036F}'
            | '\u{0610}'..='\u{061A}'
            | '\u{061C}'
            | '\u{064B}'..='\u{065F}'
            | '\u{0670}'
            | '\u{06D6}'..='\u{06ED}'
            | '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2066}'..='\u{2069}'
            | '\u{FEFF}'
    )
}

/// The same for two texts that a person takes for the same: capital and small letters, Arabic
/// with and without its vowels and with either kind of digits.
pub fn search_fold(text: &str) -> String {
    let mut out = String::new();
    for c in text.case_fold() {
        match c {
            '\u{064B}'..='\u{065F}'
            | '\u{0670}'
            | '\u{06D6}'..='\u{06ED}'
            | '\u{0640}'
            | '\u{061C}'
            | '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2066}'..='\u{2069}'
            | '\u{FEFF}' => {}
            'أ' | 'إ' | 'آ' | 'ٱ' => out.push('ا'),
            '٠'..='٩' => {
                out.push(char::from_u32('0' as u32 + (c as u32 - '٠' as u32)).unwrap_or(c))
            }
            '۰'..='۹' => {
                out.push(char::from_u32('0' as u32 + (c as u32 - '۰' as u32)).unwrap_or(c))
            }
            _ => out.push(c),
        }
    }
    out
}

/// The first `length` letters, each with the marks that belong to it.
pub fn short(text: &str, length: usize) -> String {
    let mut out = String::new();
    let mut base_count = 0usize;
    for c in text.chars() {
        if is_combining_or_format(c) {
            if base_count > 0 {
                out.push(c);
            }
        } else {
            if base_count >= length {
                break;
            }
            base_count += 1;
            out.push(c);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arabic_harakat_do_not_reduce_base_letter_title_budget() {
        let vowelled = "أَشْرَقَ النُّورُ فِي المَدِينَةِ القَدِيمَةِ عِنْدَ الفَجْرِ البَاكِرِ";
        let truncated = short(vowelled, 15);
        let base_count = truncated
            .chars()
            .filter(|c| !is_combining_or_format(*c))
            .count();
        assert_eq!(base_count, 15);
        assert!(truncated.starts_with("أَشْرَقَ النُّورُ"));
    }

    #[test]
    fn search_fold_matches_unvowelled_arabic_and_eastern_numerals() {
        assert_eq!(
            search_fold("أَشْرَقَ النُّورُ — مَقْطَع ١٢"),
            search_fold("اشرق النور — مقطع 12")
        );
        assert_eq!(search_fold("Straße"), search_fold("STRASSE"));
    }
}
