import logging
import spacy

logger = logging.getLogger(__name__)

# Try loading the model, but it might need to be downloaded
try:
    nlp = spacy.load("en_core_web_sm")
except OSError:
    import spacy.cli

    logger.info("Downloading en_core_web_sm spacy model")
    spacy.cli.download("en_core_web_sm")
    nlp = spacy.load("en_core_web_sm")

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
