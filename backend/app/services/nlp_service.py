import logging

import spacy

logger = logging.getLogger(__name__)

# Prefer the full model when available; fall back to a lightweight pipeline
# instead of trying to install packages at runtime.
try:
    nlp = spacy.load("en_core_web_sm")
except OSError:
    logger.warning("en_core_web_sm is not installed; using spacy.blank('en') fallback")
    nlp = spacy.blank("en")

class NLPService:
    @staticmethod
    def extract_hints(text: str) -> dict[str, list[str]]:
        doc = nlp(text)
        entities = {"DATE": [], "MONEY": [], "ORG": [], "CARDINAL": []}
        
        for ent in doc.ents:
            if ent.label_ in entities:
                if ent.text not in entities[ent.label_]:
                    entities[ent.label_].append(ent.text)
                    
        return entities
