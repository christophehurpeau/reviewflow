import type { PublicHolidaysCountry } from "@reviewflow/modules";
import { FilterableSelect, FormField, Text, View } from "alouette";
import type { ReactNode } from "react";
import type { ControlProps } from "./AccountOptionsFields.tsx";
import { optionDocs } from "./optionDescriptions.ts";

const noHolidays = "none";
const wholeCountry = "all";

interface PublicHolidaysPlace {
  country: string;
  region?: string;
}

const parsePlace = (publicHolidays: string): PublicHolidaysPlace => {
  const [country = "", region] = publicHolidays.split("-");
  return { country, region };
};

/** the code itself for a place the list does not have, or not yet */
export const formatPublicHolidays = (
  publicHolidays: string,
  countries: readonly PublicHolidaysCountry[],
): string => {
  const place = parsePlace(publicHolidays);
  const country = countries.find(({ code }) => code === place.country);
  if (!country) return publicHolidays;
  const region = country.regions.find(({ code }) => code === place.region);
  return region ? `${country.name}, ${region.name}` : country.name;
};

interface PublicHolidaysSelectsProps {
  value: string;
  labelId: string;
  countries: readonly PublicHolidaysCountry[];
  onChange: (value: string) => void;
}

function PublicHolidaysSelects({
  value,
  labelId,
  countries,
  onChange,
}: PublicHolidaysSelectsProps): ReactNode {
  const { country, region } = parsePlace(value);
  const regions = countries.find(({ code }) => code === country)?.regions ?? [];

  return (
    <View className="gap-xs">
      <FilterableSelect
        aria-labelledby={labelId}
        filterPlaceholder="Filter countries"
        emptyLabel="No country matches"
        options={[
          { label: "None: weekends only", value: noHolidays },
          ...countries.map(({ code, name }) => ({ label: name, value: code })),
        ]}
        value={country || noHolidays}
        onValueChange={(next) => {
          onChange(next === noHolidays ? "" : next);
        }}
      />
      {regions.length > 0 ? (
        <FilterableSelect
          aria-label="Region"
          filterPlaceholder="Filter regions"
          emptyLabel="No region matches"
          options={[
            { label: "The whole country", value: wholeCountry },
            ...regions.map(({ code, name }) => ({ label: name, value: code })),
          ]}
          value={region ?? wholeCountry}
          onValueChange={(next) => {
            onChange(next === wholeCountry ? country : `${country}-${next}`);
          }}
        />
      ) : null}
    </View>
  );
}

interface PublicHolidaysFieldProps extends ControlProps {
  countries: readonly PublicHolidaysCountry[];
}

export function PublicHolidaysField({
  control,
  countries,
}: PublicHolidaysFieldProps): ReactNode {
  return (
    <View className="gap-xs">
      <FormField
        control={control}
        name="publicHolidays"
        label={optionDocs.options.publicHolidays.title}
        render={({ field, labelId }) => (
          <PublicHolidaysSelects
            value={field.value}
            labelId={labelId}
            countries={countries}
            onChange={field.onChange}
          />
        )}
      />
      <Text className="text-sm text-muted">
        {optionDocs.options.publicHolidays.description}
      </Text>
    </View>
  );
}
