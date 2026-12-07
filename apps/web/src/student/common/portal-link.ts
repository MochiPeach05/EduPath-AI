/**
 * A page of the student portal ("#roadmap", "#skill-gap") that a notification or a source of Trợ lý AI may open in
 * place, like the nav; anything else is not followed.
 */
export const portalLink = (link: string | null) => (link && /^#[a-z][a-z-]*$/.test(link) ? link : null);
