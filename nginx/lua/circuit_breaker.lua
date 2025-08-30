-- Circuit Breaker Implementation for NGINX
-- Prevents cascade failures by tracking upstream health

local _M = {}

-- Configuration
local config = {
    failure_threshold = 5,        -- Number of failures to trigger circuit breaker
    recovery_timeout = 30,        -- Seconds before attempting recovery
    half_open_requests = 3,       -- Number of requests to test during recovery
    success_threshold = 2,        -- Successful requests needed to close circuit
    window_time = 60,             -- Time window for failure counting
}

-- Circuit breaker states
local CLOSED = "closed"       -- Normal operation
local OPEN = "open"          -- Circuit is open, requests fail immediately
local HALF_OPEN = "half_open" -- Testing if service has recovered

-- Get current timestamp
local function get_timestamp()
    return ngx.time()
end

-- Get circuit breaker data for an upstream
local function get_circuit_data(upstream)
    local stats_dict = ngx.shared.circuit_breaker_stats
    local data_json = stats_dict:get(upstream)
    
    if not data_json then
        return {
            state = CLOSED,
            failure_count = 0,
            last_failure_time = 0,
            half_open_requests = 0,
            half_open_successes = 0,
            total_failures = 0,
            total_requests = 0,
            last_state_change = get_timestamp()
        }
    end
    
    local cjson = require "cjson"
    local success, data = pcall(cjson.decode, data_json)
    
    if not success then
        ngx.log(ngx.ERR, "Failed to decode circuit breaker data for " .. upstream)
        return {
            state = CLOSED,
            failure_count = 0,
            last_failure_time = 0,
            half_open_requests = 0,
            half_open_successes = 0,
            total_failures = 0,
            total_requests = 0,
            last_state_change = get_timestamp()
        }
    end
    
    return data
end

-- Save circuit breaker data
local function save_circuit_data(upstream, data)
    local stats_dict = ngx.shared.circuit_breaker_stats
    local cjson = require "cjson"
    
    local success, data_json = pcall(cjson.encode, data)
    if not success then
        ngx.log(ngx.ERR, "Failed to encode circuit breaker data for " .. upstream)
        return false
    end
    
    local ok, err = stats_dict:set(upstream, data_json, 3600) -- 1 hour expiry
    if not ok then
        ngx.log(ngx.ERR, "Failed to save circuit breaker data for " .. upstream .. ": " .. (err or "unknown error"))
        return false
    end
    
    return true
end

-- Check if circuit should be opened
local function should_open_circuit(data)
    local current_time = get_timestamp()
    
    -- Reset failure count if window has expired
    if current_time - data.last_failure_time > config.window_time then
        data.failure_count = 0
        return false
    end
    
    return data.failure_count >= config.failure_threshold
end

-- Check if circuit should transition to half-open
local function should_half_open_circuit(data)
    local current_time = get_timestamp()
    return current_time - data.last_state_change >= config.recovery_timeout
end

-- Check if circuit should be closed from half-open
local function should_close_circuit(data)
    return data.half_open_successes >= config.success_threshold
end

-- Transition circuit breaker state
local function transition_state(data, new_state, reason)
    local old_state = data.state
    data.state = new_state
    data.last_state_change = get_timestamp()
    
    if new_state == HALF_OPEN then
        data.half_open_requests = 0
        data.half_open_successes = 0
    elseif new_state == CLOSED then
        data.failure_count = 0
        data.half_open_requests = 0
        data.half_open_successes = 0
    end
    
    ngx.log(ngx.INFO, string.format(
        "Circuit breaker state transition: %s -> %s (%s)",
        old_state, new_state, reason or "no reason"
    ))
end

-- Check if upstream is healthy (main function)
function _M.is_healthy(upstream)
    local data = get_circuit_data(upstream)
    local current_time = get_timestamp()
    
    data.total_requests = data.total_requests + 1
    
    if data.state == CLOSED then
        -- Normal operation
        save_circuit_data(upstream, data)
        return true
        
    elseif data.state == OPEN then
        -- Circuit is open, check if we should transition to half-open
        if should_half_open_circuit(data) then
            transition_state(data, HALF_OPEN, "recovery timeout reached")
            save_circuit_data(upstream, data)
            return true
        else
            save_circuit_data(upstream, data)
            return false
        end
        
    elseif data.state == HALF_OPEN then
        -- Testing phase, allow limited requests
        if data.half_open_requests < config.half_open_requests then
            data.half_open_requests = data.half_open_requests + 1
            save_circuit_data(upstream, data)
            return true
        else
            -- Already sent enough test requests, reject until we get results
            save_circuit_data(upstream, data)
            return false
        end
    end
    
    save_circuit_data(upstream, data)
    return false
end

-- Record a failure
function _M.record_failure(upstream)
    local data = get_circuit_data(upstream)
    local current_time = get_timestamp()
    
    data.total_failures = data.total_failures + 1
    data.last_failure_time = current_time
    
    if data.state == CLOSED then
        data.failure_count = data.failure_count + 1
        
        if should_open_circuit(data) then
            transition_state(data, OPEN, "failure threshold exceeded")
        end
        
    elseif data.state == HALF_OPEN then
        -- Failure during testing, go back to open
        transition_state(data, OPEN, "failure during half-open testing")
    end
    
    save_circuit_data(upstream, data)
    
    ngx.log(ngx.WARN, string.format(
        "Circuit breaker recorded failure for %s (state: %s, failures: %d)",
        upstream, data.state, data.failure_count
    ))
end

-- Record a success
function _M.record_success(upstream)
    local data = get_circuit_data(upstream)
    
    if data.state == HALF_OPEN then
        data.half_open_successes = data.half_open_successes + 1
        
        if should_close_circuit(data) then
            transition_state(data, CLOSED, "successful recovery")
        end
        
        save_circuit_data(upstream, data)
        
        ngx.log(ngx.INFO, string.format(
            "Circuit breaker recorded success for %s (half-open successes: %d/%d)",
            upstream, data.half_open_successes, config.success_threshold
        ))
    end
end

-- Get circuit breaker status for monitoring
function _M.get_status(upstream)
    local data = get_circuit_data(upstream)
    local current_time = get_timestamp()
    
    return {
        upstream = upstream,
        state = data.state,
        failure_count = data.failure_count,
        total_failures = data.total_failures,
        total_requests = data.total_requests,
        last_failure_time = data.last_failure_time,
        last_state_change = data.last_state_change,
        time_since_last_failure = current_time - data.last_failure_time,
        time_since_state_change = current_time - data.last_state_change,
        half_open_requests = data.half_open_requests,
        half_open_successes = data.half_open_successes,
        config = config
    }
end

-- Show status for all upstreams (for monitoring endpoint)
function _M.show_status()
    local stats_dict = ngx.shared.circuit_breaker_stats
    local keys = stats_dict:get_keys(0) -- Get all keys
    local cjson = require "cjson"
    local status = {}
    
    for _, upstream in ipairs(keys) do
        status[upstream] = _M.get_status(upstream)
    end
    
    ngx.header.content_type = "application/json"
    ngx.say(cjson.encode({
        circuit_breakers = status,
        timestamp = get_timestamp(),
        config = config
    }))
end

-- Reset circuit breaker for an upstream (for admin operations)
function _M.reset(upstream)
    local stats_dict = ngx.shared.circuit_breaker_stats
    local ok, err = stats_dict:delete(upstream)
    
    if ok then
        ngx.log(ngx.INFO, "Circuit breaker reset for " .. upstream)
        return true
    else
        ngx.log(ngx.ERR, "Failed to reset circuit breaker for " .. upstream .. ": " .. (err or "unknown error"))
        return false
    end
end

-- Configure circuit breaker parameters
function _M.configure(new_config)
    for key, value in pairs(new_config) do
        if config[key] ~= nil then
            config[key] = value
            ngx.log(ngx.INFO, string.format(
                "Circuit breaker config updated: %s = %s",
                key, tostring(value)
            ))
        end
    end
end

return _M