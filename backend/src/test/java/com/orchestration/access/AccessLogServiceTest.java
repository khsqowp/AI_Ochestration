package com.orchestration.access;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AccessLogServiceTest {

  @Mock private AccessEventRepository events;
  @Mock private IpLocationRepository locations;
  @Mock private GeoLocator geo;
  @Mock private AccessIpStatsRepository ipStats;
  @Mock private AccessUserStatsRepository userStats;
  @Mock private AccessTotalStatsRepository totalStats;

  private AccessLogService service() { return new AccessLogService(events, locations, geo, ipStats, userStats, totalStats); }

  private static AccessLogService.Hit hit(String email, String displayName) {
    return new AccessLogService.Hit("1.2.3.4", "GET", "/api/tasks", 200, "ua", true, "api",
        email, displayName, null, null, null, null, null);
  }

  @Test
  void record_savesTheAuthenticatedUsersEmailAndDisplayName() {
    service().record(hit("skshieldus@example.com", "SK쉴더스"));

    var captor = org.mockito.ArgumentCaptor.forClass(AccessEvent.class);
    org.mockito.Mockito.verify(events).save(captor.capture());
    assertThat(captor.getValue().getUserEmail()).isEqualTo("skshieldus@example.com");
    assertThat(captor.getValue().getUserDisplayName()).isEqualTo("SK쉴더스");
  }

  @Test
  void record_leavesUserFieldsNull_forAnonymousHits() {
    service().record(hit(null, null));

    var captor = org.mockito.ArgumentCaptor.forClass(AccessEvent.class);
    org.mockito.Mockito.verify(events).save(captor.capture());
    assertThat(captor.getValue().getUserEmail()).isNull();
    assertThat(captor.getValue().getUserDisplayName()).isNull();
  }

  @Test
  void record_updatesIpAndTotalStatsForHit() {
    service().record(hit(null, null));

    verify(ipStats).upsert(org.mockito.ArgumentMatchers.eq("1.2.3.4"), org.mockito.ArgumentMatchers.eq(1), any(Instant.class));
    verify(totalStats).increment();
  }

  @Test
  void record_updatesUserStatsOnlyForAuthenticatedHit() {
    service().record(hit(null, null));
    org.mockito.Mockito.verify(userStats, org.mockito.Mockito.never())
        .upsert(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any(), any(Instant.class));

    service().record(hit("user@example.com", "User"));
    verify(userStats).upsert(org.mockito.ArgumentMatchers.eq("user@example.com"), org.mockito.ArgumentMatchers.eq("User"), any(Instant.class));
  }

  @Test
  void summary_aggregatesUsers_sortedByMostRecentActivity() {
    when(locations.findAll()).thenReturn(List.of());
    when(ipStats.findAll()).thenReturn(List.of());
    when(events.findAllByOrderByTsDesc(any())).thenReturn(List.of());
    when(userStats.findAll()).thenReturn(List.of(
        new AccessUserStats("older@example.com", "Older", 3, Instant.parse("2026-09-20T00:00:00Z")),
        new AccessUserStats("newer@example.com", "Newer", 5, Instant.parse("2026-09-22T00:00:00Z"))));

    List<AccessLogService.UserSummary> users = service().summary().users();

    assertThat(users).extracting(AccessLogService.UserSummary::email)
        .containsExactly("newer@example.com", "older@example.com");
    assertThat(users.get(0).hits()).isEqualTo(5);
  }

  @Test
  void summary_reusesCachedResultWithinTtl() {
    when(locations.findAll()).thenReturn(List.of());
    when(ipStats.findAll()).thenReturn(List.of());
    when(events.findAllByOrderByTsDesc(any())).thenReturn(List.of());
    when(userStats.findAll()).thenReturn(List.of());

    var service = service();
    service.summary();
    service.summary();

    verify(ipStats, times(1)).findAll();
  }

  @Test
  void activityByUser_returnsOnlyThatAccountsEvents() {
    when(locations.findAll()).thenReturn(List.of());
    AccessEvent theirs = new AccessEvent("9.9.9.9", "GET", "/api/tasks", 200, "ua", true, "api",
        "target@example.com", "Target");
    when(events.findByUserEmailOrderByTsDesc(org.mockito.ArgumentMatchers.eq("target@example.com"), any()))
        .thenReturn(List.of(theirs));

    List<AccessLogService.Recent> activity = service().activityByUser("target@example.com");

    assertThat(activity).hasSize(1);
    assertThat(activity.get(0).userEmail()).isEqualTo("target@example.com");
  }

  @Test
  void purgeOld_deletesOldestBatchesUntilTableIsUnderOneGiB() {
    AccessEvent first = new AccessEvent("1.1.1.1", "GET", "/", 200, "ua", false, "api", null, null);
    AccessEvent second = new AccessEvent("2.2.2.2", "GET", "/", 200, "ua", false, "api", null, null);
    when(events.tableSizeBytes()).thenReturn(1_200_000_000L, 1_100_000_000L, 1_000_000_000L);
    when(events.findTop5000ByOrderByTsAsc()).thenReturn(List.of(first), List.of(second));

    service().purgeOld();

    verify(events, times(2)).deleteAll(org.mockito.ArgumentMatchers.<Iterable<AccessEvent>>any());
    verify(events, times(3)).tableSizeBytes();
    verify(events, times(2)).findTop5000ByOrderByTsAsc();
  }

  @Test
  void purgeOld_stopsWhenTableIsEmptyEvenIfSizeRemainsOverCap() {
    when(events.tableSizeBytes()).thenReturn(1_200_000_000L);
    when(events.findTop5000ByOrderByTsAsc()).thenReturn(List.of());

    service().purgeOld();

    verify(events).findTop5000ByOrderByTsAsc();
    verify(events).tableSizeBytes();
    verify(events, org.mockito.Mockito.never()).deleteAll(org.mockito.ArgumentMatchers.<Iterable<AccessEvent>>any());
  }

}
