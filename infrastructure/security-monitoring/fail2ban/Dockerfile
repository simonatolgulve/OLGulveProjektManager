FROM ubuntu:22.04

# Install dependencies
RUN apt-get update && apt-get install -y \
    fail2ban \
    iptables \
    ipset \
    rsyslog \
    python3 \
    python3-pip \
    python3-pyinotify \
    python3-systemd \
    wget \
    curl \
    netcat \
    && rm -rf /var/lib/apt/lists/*

# Install additional Python packages for advanced filtering
RUN pip3 install --no-cache-dir \
    regex \
    geoip2 \
    maxminddb \
    dnspython \
    pytz

# Create directories
RUN mkdir -p /var/run/fail2ban /var/lib/fail2ban

# Copy configuration files
COPY jail.local /etc/fail2ban/
COPY filter.d/* /etc/fail2ban/filter.d/
COPY action.d/* /etc/fail2ban/action.d/

# Create startup script
RUN echo '#!/bin/bash\n\
# Start rsyslog\n\
service rsyslog start\n\
\n\
# Create fail2ban socket\n\
mkdir -p /var/run/fail2ban\n\
\n\
# Start fail2ban in foreground\n\
fail2ban-server -f -x -v start\n' > /start.sh && chmod +x /start.sh

# Expose fail2ban socket
VOLUME ["/var/lib/fail2ban", "/var/log"]

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD fail2ban-client ping || exit 1

# Run fail2ban
CMD ["/start.sh"]