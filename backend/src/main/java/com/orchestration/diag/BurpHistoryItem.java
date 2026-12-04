package com.orchestration.diag;

import jakarta.persistence.*;
import java.util.UUID;

@Entity
@Table(name = "burp_history_item", indexes = {
    @Index(name = "idx_burp_item_source", columnList = "source_id"),
    @Index(name = "idx_burp_item_user_host", columnList = "uploaded_by_user_id,host"),
    @Index(name = "idx_burp_item_user_status", columnList = "uploaded_by_user_id,status_code"),
    @Index(name = "idx_burp_item_user_mime", columnList = "uploaded_by_user_id,mime_type"),
    @Index(name = "idx_burp_item_user_captured", columnList = "uploaded_by_user_id,captured_at")})
class BurpHistoryItem {
  @Id @Column(columnDefinition = "BINARY(16)") private UUID id;
  @Column(name = "source_id", nullable = false, columnDefinition = "BINARY(16)") private UUID sourceId;
  @Column(name = "dedupe_key", nullable = false, length = 512) private String dedupeKey;
  @Column(length = 255) private String host;
  @Column(length = 16) private String method;
  @Column(columnDefinition = "TEXT") private String url;
  @Column(columnDefinition = "TEXT") private String path;
  @Column(name = "has_params", nullable = false) private boolean hasParams;
  @Column(name = "status_code", length = 10) private String statusCode;
  @Column(name = "response_length") private Long responseLength;
  @Column(name = "mime_type", length = 255) private String mimeType;
  @Column(length = 32) private String extension;
  @Column(length = 16) private String protocol;
  @Column(length = 64) private String ip;
  @Column(length = 500) private String comment;
  @Column(name = "highlight_color", length = 16) private String highlightColor;
  @Column(name = "captured_at", length = 64) private String capturedAt;
  @Column(name = "request_body_ref", length = 80) private String requestBodyRef;
  @Column(name = "response_body_ref", length = 80) private String responseBodyRef;
  @Column(name = "request_size") private Long requestSize;
  @Column(name = "response_size") private Long responseSize;
  @Column(name = "body_text", columnDefinition = "MEDIUMTEXT") private String bodyText;
  @Column(name = "body_text_attempted", nullable = false) private boolean bodyTextAttempted;
  @Column(name = "uploaded_by_user_id", nullable = false, columnDefinition = "BINARY(16)") private UUID uploadedByUserId;
  protected BurpHistoryItem() {}
  BurpHistoryItem(UUID sourceId, UUID userId, String key, String host, String method, String url, String path,
      boolean params, String status, Long responseLength, String mime, String extension, String protocol,
      String ip, String comment, String capturedAt, String requestRef, String responseRef, Long requestSize, Long responseSize) {
    this(sourceId,userId,key,host,method,url,path,params,status,responseLength,mime,extension,protocol,ip,comment,capturedAt,
        requestRef,responseRef,requestSize,responseSize,null);
  }
  BurpHistoryItem(UUID sourceId, UUID userId, String key, String host, String method, String url, String path,
      boolean params, String status, Long responseLength, String mime, String extension, String protocol,
      String ip, String comment, String capturedAt, String requestRef, String responseRef, Long requestSize, Long responseSize, String bodyText) {
    id = UUID.randomUUID(); this.sourceId = sourceId; uploadedByUserId = userId; dedupeKey = key; this.host = host;
    this.method = method; this.url = url; this.path = path; hasParams = params; statusCode = status;
    this.responseLength = responseLength; mimeType = mime; this.extension = extension; this.protocol = protocol;
    this.ip = ip; this.comment = comment; this.capturedAt = capturedAt; requestBodyRef = requestRef;
    responseBodyRef = responseRef; this.requestSize = requestSize; this.responseSize = responseSize; this.bodyText = bodyText;
    bodyTextAttempted = bodyText != null;
  }
  UUID getId() { return id; }
  String getDedupeKey() { return dedupeKey; }
  void replaceWith(BurpHistoryItem value) {
    sourceId=value.sourceId; dedupeKey=value.dedupeKey; host=value.host; method=value.method; url=value.url; path=value.path;
    hasParams=value.hasParams; statusCode=value.statusCode; responseLength=value.responseLength; mimeType=value.mimeType;
    extension=value.extension; protocol=value.protocol; ip=value.ip;
    if (comment == null || comment.isBlank()) comment=value.comment;
    if (highlightColor == null) highlightColor=value.highlightColor;
    capturedAt=value.capturedAt;
    requestBodyRef=value.requestBodyRef; responseBodyRef=value.responseBodyRef; requestSize=value.requestSize;
    responseSize=value.responseSize; bodyText=value.bodyText; bodyTextAttempted=value.bodyTextAttempted; uploadedByUserId=value.uploadedByUserId;
  }
  UUID getSourceId() { return sourceId; }
  String getRequestBodyRef() { return requestBodyRef; }
  String getResponseBodyRef() { return responseBodyRef; }
  UUID getUploadedByUserId() { return uploadedByUserId; }
  String getHost() { return host; }
  String getMethod() { return method; }
  String getUrl() { return url; }
  String getPath() { return path; }
  boolean isHasParams() { return hasParams; }
  String getStatusCode() { return statusCode; }
  Long getResponseLength() { return responseLength; }
  String getMimeType() { return mimeType; }
  String getExtension() { return extension; }
  String getProtocol() { return protocol; }
  String getIp() { return ip; }
  String getComment() { return comment; }
  void setComment(String value) { comment = value; }
  String getHighlightColor() { return highlightColor; }
  void setHighlightColor(String value) { highlightColor = value; }
  String getCapturedAt() { return capturedAt; }
  Long getRequestSize() { return requestSize; }
  Long getResponseSize() { return responseSize; }
  String getBodyText() { return bodyText; }
  void setBodyText(String value) { bodyText = value; }
  boolean isBodyTextAttempted() { return bodyTextAttempted; }
  void setBodyTextAttempted(boolean value) { bodyTextAttempted = value; }
}
