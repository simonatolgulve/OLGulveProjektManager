from dataclasses import dataclass
from typing import List, Dict, Any, Optional
from enum import Enum
import asyncio
from abc import ABC, abstractmethod
import logging

logger = logging.getLogger(__name__)

class ProcessingStage(Enum):
    RECEIVED = "received"
    PREPROCESSING = "preprocessing"
    SEGMENTATION = "segmentation"
    OCR = "ocr"
    MEASUREMENT = "measurement"
    VALIDATION = "validation"
    COMPLETED = "completed"
    FAILED = "failed"

@dataclass
class ProcessingContext:
    document_id: str
    file_path: str
    stage: ProcessingStage
    metadata: Dict[str, Any]
    results: Dict[str, Any]
    errors: List[str]
    
class AIProcessor(ABC):
    """Base class for AI processors"""
    
    @abstractmethod
    async def process(self, context: ProcessingContext) -> ProcessingContext:
        pass
    
    @abstractmethod
    def validate_input(self, context: ProcessingContext) -> bool:
        pass
    
    @abstractmethod
    def get_confidence_threshold(self) -> float:
        pass

class EventBus:
    """Simple event bus for progress notifications"""
    
    def __init__(self):
        self.subscribers = []
    
    async def publish(self, event: Dict[str, Any]):
        """Publish event to all subscribers"""
        for subscriber in self.subscribers:
            try:
                await subscriber(event)
            except Exception as e:
                logger.error(f"Error publishing event to subscriber: {e}")
    
    def subscribe(self, callback):
        """Subscribe to events"""
        self.subscribers.append(callback)

class AIPipeline:
    def __init__(self, processors: List[AIProcessor]):
        self.processors = processors
        self.event_bus = EventBus()
        
    async def execute(self, document_id: str, file_path: str) -> ProcessingContext:
        context = ProcessingContext(
            document_id=document_id,
            file_path=file_path,
            stage=ProcessingStage.RECEIVED,
            metadata={},
            results={},
            errors=[]
        )
        
        try:
            for processor in self.processors:
                if not processor.validate_input(context):
                    context.errors.append(f"Validation failed for {processor.__class__.__name__}")
                    continue
                    
                logger.info(f"Processing with {processor.__class__.__name__}")
                context = await processor.process(context)
                await self.emit_progress(context)
                
                if context.stage == ProcessingStage.FAILED:
                    break
                    
        except Exception as e:
            context.stage = ProcessingStage.FAILED
            context.errors.append(str(e))
            await self.handle_failure(context)
            
        return context
    
    async def emit_progress(self, context: ProcessingContext):
        await self.event_bus.publish({
            'type': 'processing.progress',
            'document_id': context.document_id,
            'stage': context.stage.value,
            'progress': self.calculate_progress(context.stage)
        })
    
    async def handle_failure(self, context: ProcessingContext):
        await self.event_bus.publish({
            'type': 'processing.failed',
            'document_id': context.document_id,
            'errors': context.errors
        })
    
    def calculate_progress(self, stage: ProcessingStage) -> int:
        progress_map = {
            ProcessingStage.RECEIVED: 0,
            ProcessingStage.PREPROCESSING: 20,
            ProcessingStage.SEGMENTATION: 40,
            ProcessingStage.OCR: 60,
            ProcessingStage.MEASUREMENT: 80,
            ProcessingStage.VALIDATION: 90,
            ProcessingStage.COMPLETED: 100
        }
        return progress_map.get(stage, 0)