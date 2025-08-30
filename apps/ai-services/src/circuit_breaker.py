"""
Circuit Breaker Implementation for AI Services
Prevents cascade failures and provides fallback mechanisms for ML operations
"""

import asyncio
import time
import logging
from enum import Enum
from typing import Callable, Any, Optional, Dict, List
from dataclasses import dataclass, asdict
from functools import wraps
import threading
from collections import defaultdict, deque

logger = logging.getLogger(__name__)


class CircuitState(Enum):
    CLOSED = "closed"
    OPEN = "open"
    HALF_OPEN = "half_open"


@dataclass
class CircuitBreakerConfig:
    failure_threshold: int = 5
    recovery_timeout: int = 60  # seconds
    success_threshold: int = 3
    timeout: int = 30  # seconds
    monitoring_period: int = 300  # 5 minutes
    expected_failure_rate: float = 0.1  # 10%
    name: str = "default"


@dataclass
class CircuitBreakerMetrics:
    state: str
    failures: int
    successes: int
    total_requests: int
    failure_rate: float
    last_failure_time: Optional[float]
    last_success_time: Optional[float]
    state_duration: float
    uptime_percentage: float


class CircuitBreakerError(Exception):
    """Raised when circuit breaker is open"""
    pass


class TimeoutError(Exception):
    """Raised when operation times out"""
    pass


class CircuitBreaker:
    """Circuit breaker implementation with AI service optimizations"""
    
    def __init__(self, config: CircuitBreakerConfig):
        self.config = config
        self.state = CircuitState.CLOSED
        self.failures = 0
        self.successes = 0
        self.total_requests = 0
        self.last_failure_time: Optional[float] = None
        self.last_success_time: Optional[float] = None
        self.state_change_time = time.time()
        self.lock = threading.RLock()
        
        # Sliding window for failure tracking
        self.failure_window = deque(maxlen=100)
        self.success_window = deque(maxlen=100)
        
        # Callbacks
        self.on_state_change_callbacks: List[Callable[[CircuitState, Optional[Exception]], None]] = []
        
        logger.info(f"Circuit breaker '{config.name}' initialized with config: {asdict(config)}")

    def add_state_change_callback(self, callback: Callable[[CircuitState, Optional[Exception]], None]):
        """Add a callback to be called when circuit state changes"""
        self.on_state_change_callbacks.append(callback)

    def _notify_state_change(self, error: Optional[Exception] = None):
        """Notify all callbacks of state change"""
        for callback in self.on_state_change_callbacks:
            try:
                callback(self.state, error)
            except Exception as e:
                logger.error(f"Error in state change callback: {e}")

    def _update_failure_rate(self):
        """Update failure rate based on recent requests"""
        now = time.time()
        cutoff_time = now - self.config.monitoring_period
        
        # Remove old entries
        while self.failure_window and self.failure_window[0] < cutoff_time:
            self.failure_window.popleft()
        while self.success_window and self.success_window[0] < cutoff_time:
            self.success_window.popleft()

    def _get_failure_rate(self) -> float:
        """Calculate current failure rate"""
        self._update_failure_rate()
        total_recent = len(self.failure_window) + len(self.success_window)
        if total_recent == 0:
            return 0.0
        return len(self.failure_window) / total_recent

    def _should_allow_request(self) -> bool:
        """Determine if request should be allowed"""
        with self.lock:
            if self.state == CircuitState.CLOSED:
                return True
            elif self.state == CircuitState.OPEN:
                # Check if we should transition to half-open
                if time.time() - self.state_change_time >= self.config.recovery_timeout:
                    logger.info(f"Circuit breaker '{self.config.name}' transitioning to HALF_OPEN")
                    self.state = CircuitState.HALF_OPEN
                    self.state_change_time = time.time()
                    self._notify_state_change()
                    return True
                return False
            else:  # HALF_OPEN
                return True

    def _record_success(self):
        """Record a successful request"""
        with self.lock:
            self.successes += 1
            self.total_requests += 1
            self.last_success_time = time.time()
            self.success_window.append(time.time())
            
            if self.state == CircuitState.HALF_OPEN:
                if self.successes >= self.config.success_threshold:
                    logger.info(f"Circuit breaker '{self.config.name}' closing after {self.successes} successes")
                    self.state = CircuitState.CLOSED
                    self.failures = 0
                    self.successes = 0
                    self.state_change_time = time.time()
                    self._notify_state_change()

    def _record_failure(self, error: Exception):
        """Record a failed request"""
        with self.lock:
            self.failures += 1
            self.total_requests += 1
            self.last_failure_time = time.time()
            self.failure_window.append(time.time())
            
            failure_rate = self._get_failure_rate()
            
            if self.state == CircuitState.HALF_OPEN:
                logger.warning(f"Circuit breaker '{self.config.name}' opening from HALF_OPEN due to failure")
                self.state = CircuitState.OPEN
                self.state_change_time = time.time()
                self._notify_state_change(error)
            elif self.state == CircuitState.CLOSED:
                if (self.failures >= self.config.failure_threshold or 
                    failure_rate > self.config.expected_failure_rate):
                    logger.warning(f"Circuit breaker '{self.config.name}' opening after {self.failures} failures (rate: {failure_rate:.2%})")
                    self.state = CircuitState.OPEN
                    self.state_change_time = time.time()
                    self._notify_state_change(error)

    def call(self, func: Callable[..., Any], *args, **kwargs) -> Any:
        """Execute a function with circuit breaker protection"""
        if not self._should_allow_request():
            raise CircuitBreakerError(f"Circuit breaker '{self.config.name}' is OPEN")
        
        try:
            # Set up timeout
            if asyncio.iscoroutinefunction(func):
                # For async functions
                result = asyncio.wait_for(
                    func(*args, **kwargs), 
                    timeout=self.config.timeout
                )
            else:
                # For sync functions, use threading timeout
                result = self._call_with_timeout(func, *args, **kwargs)
            
            self._record_success()
            return result
            
        except Exception as error:
            self._record_failure(error)
            raise

    def _call_with_timeout(self, func: Callable[..., Any], *args, **kwargs) -> Any:
        """Execute synchronous function with timeout"""
        import signal
        
        def timeout_handler(signum, frame):
            raise TimeoutError(f"Function timed out after {self.config.timeout} seconds")
        
        # Set up timeout for sync functions
        old_handler = signal.signal(signal.SIGALRM, timeout_handler)
        signal.alarm(self.config.timeout)
        
        try:
            result = func(*args, **kwargs)
            signal.alarm(0)  # Clear the alarm
            return result
        finally:
            signal.signal(signal.SIGALRM, old_handler)

    async def acall(self, func: Callable[..., Any], *args, **kwargs) -> Any:
        """Execute an async function with circuit breaker protection"""
        if not self._should_allow_request():
            raise CircuitBreakerError(f"Circuit breaker '{self.config.name}' is OPEN")
        
        try:
            result = await asyncio.wait_for(
                func(*args, **kwargs),
                timeout=self.config.timeout
            )
            self._record_success()
            return result
            
        except Exception as error:
            self._record_failure(error)
            raise

    def get_metrics(self) -> CircuitBreakerMetrics:
        """Get current circuit breaker metrics"""
        with self.lock:
            failure_rate = self._get_failure_rate()
            state_duration = time.time() - self.state_change_time
            
            # Calculate uptime percentage
            if self.total_requests > 0:
                uptime_percentage = (self.successes / self.total_requests) * 100
            else:
                uptime_percentage = 100.0
                
            return CircuitBreakerMetrics(
                state=self.state.value,
                failures=self.failures,
                successes=self.successes,
                total_requests=self.total_requests,
                failure_rate=failure_rate,
                last_failure_time=self.last_failure_time,
                last_success_time=self.last_success_time,
                state_duration=state_duration,
                uptime_percentage=uptime_percentage
            )

    def reset(self):
        """Reset the circuit breaker to closed state"""
        with self.lock:
            logger.info(f"Circuit breaker '{self.config.name}' manually reset")
            self.state = CircuitState.CLOSED
            self.failures = 0
            self.successes = 0
            self.state_change_time = time.time()
            self.failure_window.clear()
            self.success_window.clear()
            self._notify_state_change()

    def force_open(self):
        """Force the circuit breaker to open state"""
        with self.lock:
            logger.warning(f"Circuit breaker '{self.config.name}' manually opened")
            self.state = CircuitState.OPEN
            self.state_change_time = time.time()
            self._notify_state_change()

    @property
    def is_closed(self) -> bool:
        return self.state == CircuitState.CLOSED

    @property
    def is_open(self) -> bool:
        return self.state == CircuitState.OPEN

    @property
    def is_half_open(self) -> bool:
        return self.state == CircuitState.HALF_OPEN


class CircuitBreakerRegistry:
    """Registry for managing multiple circuit breakers"""
    
    _instance = None
    _lock = threading.Lock()
    
    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super(CircuitBreakerRegistry, cls).__new__(cls)
                    cls._instance.breakers: Dict[str, CircuitBreaker] = {}
        return cls._instance

    def register(self, name: str, config: CircuitBreakerConfig) -> CircuitBreaker:
        """Register a new circuit breaker"""
        if name in self.breakers:
            logger.warning(f"Circuit breaker '{name}' already exists, returning existing instance")
            return self.breakers[name]
        
        config.name = name
        breaker = CircuitBreaker(config)
        self.breakers[name] = breaker
        
        logger.info(f"Circuit breaker '{name}' registered")
        return breaker

    def get(self, name: str) -> Optional[CircuitBreaker]:
        """Get a circuit breaker by name"""
        return self.breakers.get(name)

    def get_all_metrics(self) -> Dict[str, CircuitBreakerMetrics]:
        """Get metrics for all registered circuit breakers"""
        return {name: breaker.get_metrics() for name, breaker in self.breakers.items()}

    def reset_all(self):
        """Reset all circuit breakers"""
        for breaker in self.breakers.values():
            breaker.reset()

    def unregister(self, name: str) -> bool:
        """Unregister a circuit breaker"""
        if name in self.breakers:
            del self.breakers[name]
            logger.info(f"Circuit breaker '{name}' unregistered")
            return True
        return False


# Global registry instance
registry = CircuitBreakerRegistry()


def circuit_breaker(config: CircuitBreakerConfig):
    """Decorator for automatic circuit breaker protection"""
    def decorator(func):
        breaker_name = f"{func.__module__}.{func.__name__}"
        breaker = registry.register(breaker_name, config)
        
        if asyncio.iscoroutinefunction(func):
            @wraps(func)
            async def async_wrapper(*args, **kwargs):
                return await breaker.acall(func, *args, **kwargs)
            return async_wrapper
        else:
            @wraps(func)
            def wrapper(*args, **kwargs):
                return breaker.call(func, *args, **kwargs)
            return wrapper
    return decorator


# Specialized circuit breakers for AI services
class AIServiceCircuitBreaker(CircuitBreaker):
    """Specialized circuit breaker for AI/ML services with additional features"""
    
    def __init__(self, config: CircuitBreakerConfig, model_name: str = ""):
        super().__init__(config)
        self.model_name = model_name
        self.inference_times = deque(maxlen=100)
        self.memory_usage = deque(maxlen=100)
        
    def _record_inference_metrics(self, inference_time: float, memory_usage: float):
        """Record AI-specific metrics"""
        self.inference_times.append(inference_time)
        self.memory_usage.append(memory_usage)
        
    def get_ai_metrics(self) -> Dict[str, Any]:
        """Get AI-specific metrics"""
        base_metrics = self.get_metrics()
        
        ai_metrics = {
            "model_name": self.model_name,
            "avg_inference_time": sum(self.inference_times) / len(self.inference_times) if self.inference_times else 0,
            "max_inference_time": max(self.inference_times) if self.inference_times else 0,
            "avg_memory_usage": sum(self.memory_usage) / len(self.memory_usage) if self.memory_usage else 0,
            "max_memory_usage": max(self.memory_usage) if self.memory_usage else 0,
        }
        
        return {**asdict(base_metrics), **ai_metrics}


def ai_circuit_breaker(config: CircuitBreakerConfig, model_name: str = ""):
    """Decorator for AI service circuit breaker protection"""
    def decorator(func):
        breaker_name = f"ai.{model_name or func.__name__}"
        breaker = AIServiceCircuitBreaker(config, model_name)
        registry.breakers[breaker_name] = breaker
        
        if asyncio.iscoroutinefunction(func):
            @wraps(func)
            async def async_wrapper(*args, **kwargs):
                start_time = time.time()
                try:
                    result = await breaker.acall(func, *args, **kwargs)
                    inference_time = time.time() - start_time
                    # You might want to implement memory tracking here
                    breaker._record_inference_metrics(inference_time, 0)  # Memory usage needs to be implemented
                    return result
                except Exception:
                    inference_time = time.time() - start_time
                    breaker._record_inference_metrics(inference_time, 0)
                    raise
            return async_wrapper
        else:
            @wraps(func)
            def wrapper(*args, **kwargs):
                start_time = time.time()
                try:
                    result = breaker.call(func, *args, **kwargs)
                    inference_time = time.time() - start_time
                    breaker._record_inference_metrics(inference_time, 0)
                    return result
                except Exception:
                    inference_time = time.time() - start_time
                    breaker._record_inference_metrics(inference_time, 0)
                    raise
            return wrapper
    return decorator