FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1

COPY server.py .

VOLUME /data

EXPOSE 8000
CMD ["python", "server.py"]
