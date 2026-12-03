package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import com.orchestration.files.FileProperties;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class BurpHistoryParserTest {
  @TempDir Path temp;
  @Test void streamsItemsAndDecodesBodiesWithInternalDoctype() throws Exception {
    List<BurpHistoryItem> saved=new ArrayList<>(); BurpHistoryBatchWriter writer=saved::addAll;
    BurpHistoryParser parser=new BurpHistoryParser(new BurpHistoryBodyStore(new FileProperties(temp.toString(),"",1)),writer);
    Path xml=temp.resolve("history.xml");
    Files.writeString(xml,"""
        <?xml version="1.0"?><!DOCTYPE items [<!ELEMENT items (item*)><!ELEMENT item ANY>]>
        <items><item><time>2024-01-01</time><url>https://example.test/a?q=1</url><host ip="192.0.2.1">example.test</host><method>POST</method><path>/a?q=1</path><request base64="true">SGVsbG8=</request><response base64="true">V29ybGQ=</response><status>200</status><responselength>5</responselength></item>
        <item><url>https://example.test/b</url><host>example.test</host><method>GET</method></item></items>
        """);
    assertEquals(2,parser.parse(xml,new BurpHistorySource("history.xml", "0".repeat(64),Files.size(xml),UUID.randomUUID())));
    assertEquals(2,saved.size()); assertEquals("POST",saved.get(0).getMethod()); assertTrue(saved.get(0).isHasParams());
    assertEquals("192.0.2.1",saved.get(0).getIp()); assertEquals("200",saved.get(0).getStatusCode());
    assertEquals(5L,saved.get(0).getRequestSize()); assertEquals(5L,saved.get(0).getResponseSize());
    assertEquals("GET",saved.get(1).getMethod()); assertNull(saved.get(1).getResponseBodyRef());
    Path requestBody=temp.resolve("burp-history-bodies").resolve(saved.get(0).getRequestBodyRef().substring(0,2)).resolve(saved.get(0).getRequestBodyRef());
    assertEquals("Hello",Files.readString(requestBody));
    Path responseBody=temp.resolve("burp-history-bodies").resolve(saved.get(0).getResponseBodyRef().substring(0,2)).resolve(saved.get(0).getResponseBodyRef());
    assertEquals("World",Files.readString(responseBody));
  }
  @Test void externalEntityIsNotExpanded() throws Exception {
    List<BurpHistoryItem> saved=new ArrayList<>(); BurpHistoryBatchWriter writer=saved::addAll;
    Path secret=temp.resolve("secret.txt"); Files.writeString(secret,"SHOULD_NOT_APPEAR"); Path xml=temp.resolve("xxe.xml");
    Files.writeString(xml,"<!DOCTYPE items [<!ENTITY xxe SYSTEM \""+secret.toUri()+"\">]><items><item><host>&xxe;</host></item></items>");
    assertEquals(1,new BurpHistoryParser(new BurpHistoryBodyStore(new FileProperties(temp.toString(),"",1)),writer)
        .parse(xml,new BurpHistorySource("xxe.xml","0".repeat(64),Files.size(xml),UUID.randomUUID())));
    assertTrue(saved.stream().noneMatch(item->"SHOULD_NOT_APPEAR".equals(item.getHost())));
  }
  @Test void dedupeKeyHashesHostMethodUrlAndBothBodyHashes() throws Exception {
    List<BurpHistoryItem> saved=new ArrayList<>();
    BurpHistoryParser parser=new BurpHistoryParser(new BurpHistoryBodyStore(new FileProperties(temp.toString(),"",1)),saved::addAll);
    Path xml=temp.resolve("dedupe.xml");
    Files.writeString(xml,"<items>"
        + item("request-a","response-a") + item("request-a","response-a")
        + item("request-b","response-a") + item("request-a","response-b") + "</items>");
    parser.parse(xml,new BurpHistorySource("dedupe.xml","0".repeat(64),Files.size(xml),UUID.randomUUID()));
    assertEquals(saved.get(0).getDedupeKey(),saved.get(1).getDedupeKey());
    assertNotEquals(saved.get(0).getDedupeKey(),saved.get(2).getDedupeKey());
    assertNotEquals(saved.get(0).getDedupeKey(),saved.get(3).getDedupeKey());
    assertEquals(64,saved.get(0).getDedupeKey().length());
  }
  @Test void itemsWithEmptyBodiesButDifferentUrlsGetDistinctDedupeKeys() throws Exception {
    List<BurpHistoryItem> saved=new ArrayList<>();
    BurpHistoryParser parser=new BurpHistoryParser(new BurpHistoryBodyStore(new FileProperties(temp.toString(),"",1)),saved::addAll);
    Path xml=temp.resolve("empty-bodies.xml");
    Files.writeString(xml,"<items>"
        + "<item><host>a.example</host><method>GET</method><url>https://a.example/one</url></item>"
        + "<item><host>b.example</host><method>GET</method><url>https://b.example/two</url></item>"
        + "<item><host>a.example</host><method>OPTIONS</method><url>https://a.example/one</url></item>"
        + "</items>");
    parser.parse(xml,new BurpHistorySource("empty-bodies.xml","0".repeat(64),Files.size(xml),UUID.randomUUID()));
    assertEquals(3,saved.size());
    assertEquals(3,saved.stream().map(BurpHistoryItem::getDedupeKey).distinct().count());
  }
  @Test void capturesOnlyOneHundredThousandDecodedCharactersAndExcludesInvalidUtf8() throws Exception {
    List<BurpHistoryItem> saved=new ArrayList<>();
    BurpHistoryParser parser=new BurpHistoryParser(new BurpHistoryBodyStore(new FileProperties(temp.toString(),"",1)),saved::addAll);
    String text=Base64.getEncoder().encodeToString("x".repeat(100_003).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String invalid=Base64.getEncoder().encodeToString(new byte[]{(byte)0xc3,0x28});
    Path xml=temp.resolve("text.xml");
    Files.writeString(xml,"<items><item><request base64=\"true\">"+text+"</request></item><item><response base64=\"true\">"+invalid+"</response></item></items>");
    parser.parse(xml,new BurpHistorySource("text.xml","0".repeat(64),Files.size(xml),UUID.randomUUID()));
    assertEquals(100_000,saved.get(0).getBodyText().length());
    assertEquals("",saved.get(1).getBodyText());
    assertEquals(2,saved.get(1).getResponseSize());
  }
  private static String item(String request,String response) {
    return "<item><request>"+request+"</request><response>"+response+"</response></item>";
  }
}
