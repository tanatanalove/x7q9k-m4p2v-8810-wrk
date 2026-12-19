package com.adskip;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;
import android.widget.LinearLayout;
import android.view.Gravity;
import android.content.Intent;
import android.provider.Settings;
import android.widget.Button;
import android.view.View;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(48, 48, 48, 48);

        TextView tvTitle = new TextView(this);
        tvTitle.setText("AdSkip - Auto Skip Iklan");
        tvTitle.setTextSize(22);
        tvTitle.setGravity(Gravity.CENTER);
        layout.addView(tvTitle);

        TextView tvDesc = new TextView(this);
        tvDesc.setText("\nAplikasi ini otomatis melewati iklan (Melolo, AdMob, dll).\n\nSilakan aktifkan layanan Aksesibilitas (Accessibility) di pengaturan perangkat Anda.");
        tvDesc.setTextSize(14);
        tvDesc.setGravity(Gravity.CENTER);
        layout.addView(tvDesc);

        Button btnSettings = new Button(this);
        btnSettings.setText("Buka Pengaturan Aksesibilitas");
        btnSettings.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                startActivity(intent);
            }
        });
        
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        params.topMargin = 48;
        btnSettings.setLayoutParams(params);
        layout.addView(btnSettings);

        setContentView(layout);
    }
}
